import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { withUser, type UserTransaction } from "@/lib/db/client";
import { brains, glossaryTerms, transcriptSegments } from "@/lib/db/schema";
import { learnFromCorrection, type LearnedTerm } from "./learn";
import type { createTermSchema, updateTermSchema } from "./schemas";

/** Paling banyak istilah yang dikirim sebagai petunjuk ke model transkripsi (batas panjang petunjuknya terbatas). */
export const MAX_GLOSSARY_HINTS = 60;

/**
 * Menyimpan istilah hasil koreksi ke kamus sebuah brain: istilah baru ditambahkan, yang sudah ada hanya
 * menambah ejaan lainnya (paling banyak 10).
 */
export async function upsertLearnedTerms(tx: UserTransaction, brainId: string, learned: LearnedTerm[]): Promise<void> {
  for (const { term, alias } of learned) {
    await tx.execute(sql`
      insert into glossary_terms (brain_id, term, aliases) values (${brainId}, ${term}, array[${alias}]::text[])
      on conflict (brain_id, lower(term)) do update
        set aliases = (
          select coalesce(array_agg(a order by o), '{}'::text[]) from (
            select a, min(ord) as o from unnest(glossary_terms.aliases || excluded.aliases) with ordinality as t(a, ord)
            group by a order by min(ord) limit 10
          ) x
        ),
            updated_at = now()`);
  }
}

/** Satu istilah kamus beserta ejaan keliru yang pernah muncul dan artinya, untuk prompt AI (docs/PLAN.md bagian 43). */
export interface GlossaryEntry {
  term: string;
  aliases: string[];
  meaning: string | null;
}

/** Istilah dari semua brain yang memuat rekaman ini, untuk petunjuk transkripsi dan kamus prompt AI. */
export async function glossaryEntries(tx: UserTransaction, recordingId: string): Promise<GlossaryEntry[]> {
  const result = await tx.execute(sql`
    select term, aliases, meaning from (
      select distinct on (lower(term)) term, aliases, meaning, updated_at from glossary_terms
      where brain_id in (select brain_id from brain_recordings where recording_id = ${recordingId})
         -- Kamus Main Brain pemilik tetap dipakai walau rekamannya tidak masuk Main Brain (docs/PLAN.md bagian 30).
         or brain_id in (select b.id from brains b join recordings r on r.owner_id = b.owner_id
                         where r.id = ${recordingId} and b.type = 'main')
      order by lower(term), updated_at desc
    ) t
    order by updated_at desc
    limit ${MAX_GLOSSARY_HINTS}`);
  return result.rows.map(toEntry);
}

/** Kamus satu brain, untuk summary brain. */
export async function brainGlossary(tx: UserTransaction, brainId: string): Promise<GlossaryEntry[]> {
  const result = await tx.execute(sql`
    select term, aliases, meaning from glossary_terms where brain_id = ${brainId}
    order by updated_at desc limit ${MAX_GLOSSARY_HINTS}`);
  return result.rows.map(toEntry);
}

function toEntry(row: Record<string, unknown>): GlossaryEntry {
  return {
    term: String(row.term),
    aliases: Array.isArray(row.aliases) ? row.aliases.map(String) : [],
    meaning: typeof row.meaning === "string" && row.meaning.trim() ? row.meaning.trim() : null,
  };
}

/** Istilah saja, untuk petunjuk ejaan model transkripsi. */
export async function glossaryHints(tx: UserTransaction, recordingId: string): Promise<string[]> {
  return (await glossaryEntries(tx, recordingId)).map((e) => e.term);
}

/** Menambah istilah. `null` bila istilahnya sudah ada; ditolak database bila brain-nya tidak boleh disunting. */
export async function addTerm(
  databaseUrl: string,
  userId: string,
  brainId: string,
  input: z.output<typeof createTermSchema>,
): Promise<string | null> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(glossaryTerms)
      .values({ brainId, ...input })
      .onConflictDoNothing()
      .returning({ id: glossaryTerms.id }),
  );
  return row?.id ?? null;
}

/** Mengubah istilah; `false` bila tidak ditemukan. Ditolak database bila namanya sudah dipakai istilah lain. */
export async function updateTerm(
  databaseUrl: string,
  userId: string,
  brainId: string,
  termId: string,
  patch: z.output<typeof updateTermSchema>,
): Promise<boolean> {
  const updated = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(glossaryTerms)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(glossaryTerms.id, termId), eq(glossaryTerms.brainId, brainId)))
      .returning({ id: glossaryTerms.id }),
  );
  return updated.length > 0;
}

export async function deleteTerm(databaseUrl: string, userId: string, brainId: string, termId: string): Promise<boolean> {
  const deleted = await withUser(databaseUrl, userId, (tx) =>
    tx
      .delete(glossaryTerms)
      .where(and(eq(glossaryTerms.id, termId), eq(glossaryTerms.brainId, brainId)))
      .returning({ id: glossaryTerms.id }),
  );
  return deleted.length > 0;
}

/**
 * Mengoreksi teks satu bagian transkrip. Teks asli tetap tersimpan (`text`); koreksi masuk ke `edited_text`. Kata yang
 * diganti dipelajari ke kamus Main Brain pemilik (docs/PLAN.md bagian 10). `null` bila bagian itu tidak ada atau
 * pengguna bukan pemilik rekamannya.
 */
export async function correctSegment(
  databaseUrl: string,
  userId: string,
  recordingId: string,
  seq: number,
  text: string,
): Promise<{ text: string; learned: number } | null> {
  const thisSegment = and(eq(transcriptSegments.recordingId, recordingId), eq(transcriptSegments.seq, seq));
  return withUser(databaseUrl, userId, async (tx) => {
    const [segment] = await tx
      .select({ text: transcriptSegments.text, edited: transcriptSegments.editedText })
      .from(transcriptSegments)
      .where(thisSegment);
    if (!segment) return null;
    // Sama dengan teks asli berarti koreksi dibatalkan.
    const reverted = text === segment.text;
    // Anggota Collective Brain bisa membaca transkrip, tetapi hanya pemilik rekaman yang mengubahnya (RLS).
    const changed = await tx
      .update(transcriptSegments)
      .set({ editedText: reverted ? null : text, isUncertain: false })
      .where(thisSegment)
      .returning({ seq: transcriptSegments.seq });
    if (changed.length === 0) return null;
    // Mengembalikan teks ke aslinya adalah pembatalan, bukan koreksi baru: tidak ada yang dipelajari.
    const learned = reverted ? [] : learnFromCorrection(segment.edited ?? segment.text, text);
    if (learned.length > 0) {
      const [main] = await tx
        .select({ id: brains.id })
        .from(brains)
        .where(and(eq(brains.ownerId, userId), eq(brains.type, "main")));
      if (main) await upsertLearnedTerms(tx, main.id, learned);
    }
    return { text, learned: learned.length };
  });
}
