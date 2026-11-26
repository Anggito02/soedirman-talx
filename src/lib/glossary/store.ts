import { sql } from "drizzle-orm";
import type { UserTransaction } from "@/lib/db/client";
import type { LearnedTerm } from "./learn";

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

/** Istilah dari semua brain yang memuat rekaman ini, untuk petunjuk transkripsi. */
export async function glossaryHints(tx: UserTransaction, recordingId: string): Promise<string[]> {
  const result = await tx.execute(sql`
    select term from glossary_terms
    where brain_id in (select brain_id from brain_recordings where recording_id = ${recordingId})
       -- Kamus Main Brain pemilik tetap dipakai walau rekamannya tidak masuk Main Brain (docs/PLAN.md bagian 30).
       or brain_id in (select b.id from brains b join recordings r on r.owner_id = b.owner_id
                       where r.id = ${recordingId} and b.type = 'main')
    group by lower(term), term
    order by max(updated_at) desc
    limit ${MAX_GLOSSARY_HINTS}`);
  return result.rows.map((r) => String(r.term));
}
