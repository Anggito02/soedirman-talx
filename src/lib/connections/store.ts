import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { brainRecordings, linkSuggestions, recordingEmbeddings } from "@/lib/db/schema";
import { toVectorLiteral } from "@/lib/concepts/merge";
import { extractionSchema, type Extraction } from "@/lib/pipeline/schemas";

/**
 * Akses database untuk saran koneksi (docs/PLAN.md bagian 11 dan 14, Fase 3 potongan kedua). Semua kueri atas nama
 * pengguna yang melihat saran, jadi Row Level Security menjamin aturan 6: brain dan isi yang tidak boleh ia lihat tidak
 * pernah ikut dihitung.
 */

/** Kemiripan minimal sebuah brain untuk diperiksa AI. Perkiraan awal; perlu dikalibrasi dengan data nyata. */
export const SUGGEST_THRESHOLD = 0.55;
export const MAX_CANDIDATES = 3;
/** Rekaman tanpa embedding yang dihitung dalam satu kali pencarian. */
export const BACKFILL_LIMIT = 40;

const sourceRow = z.object({ id: z.string(), title: z.string(), data: z.unknown() });

/** Judul dan ekstraksi netral rekaman-rekaman yang boleh dibaca pengguna. Rekaman tanpa ekstraksi dilewati. */
export async function loadRecordingSources(
  databaseUrl: string,
  userId: string,
  recordingIds: string[],
): Promise<Array<{ id: string; title: string; parts: Extraction[] }>> {
  if (recordingIds.length === 0) return [];
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (q) => q`select r.id, r.title, e.data
             from recordings r join extractions e on e.recording_id = r.id
             where r.id = any(${recordingIds}::uuid[])
             order by r.id, e.part_seq`,
  );
  const byId = new Map<string, { id: string; title: string; parts: Extraction[] }>();
  for (const row of z.array(sourceRow).parse(rows)) {
    const parsed = extractionSchema.safeParse(row.data);
    if (!parsed.success) continue;
    const entry = byId.get(row.id) ?? { id: row.id, title: row.title, parts: [] };
    entry.parts.push(parsed.data);
    byId.set(row.id, entry);
  }
  return [...byId.values()];
}

/** Rekaman di brain kandidat (dan rekaman ini sendiri) yang sudah selesai tetapi belum punya embedding. */
export async function recordingsMissingEmbedding(databaseUrl: string, userId: string, recordingId: string): Promise<string[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (q) => q`select distinct r.id
             from recordings r
             where r.status = 'done'
               and not exists (select 1 from recording_embeddings e where e.recording_id = r.id)
               and (r.id = ${recordingId}
                    or exists (select 1 from brain_recordings br join brains b on b.id = br.brain_id
                               where br.recording_id = r.id and b.type <> 'main' and can_edit_brain(b.id)))
             limit ${BACKFILL_LIMIT}`,
  );
  return z
    .array(z.object({ id: z.string() }))
    .parse(rows)
    .map((r) => r.id);
}

export async function saveRecordingEmbeddings(
  databaseUrl: string,
  userId: string,
  items: Array<{ recordingId: string; embedding: number[] }>,
  model: string,
): Promise<void> {
  if (items.length === 0) return;
  const rows = items.map((i) => ({ recording_id: i.recordingId, embedding: toVectorLiteral(i.embedding) }));
  await withUser(databaseUrl, userId, (tx) =>
    tx.execute(sql`
      insert into recording_embeddings (recording_id, embedding, model)
      select recording_id, embedding::vector, ${model}
      from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as x(recording_id uuid, embedding text)
      on conflict (recording_id) do nothing`),
  );
}

/**
 * Menghapus embedding rekaman milik pengguna, supaya dihitung ulang dari ekstraksi terbaru (mis. setelah rekaman
 * diproses ulang). Embedding rekaman orang lain tidak bisa ditimpa atau dihapus (Row Level Security).
 */
export async function forgetOwnEmbedding(databaseUrl: string, userId: string, recordingId: string): Promise<void> {
  await withUser(databaseUrl, userId, (tx) => tx.delete(recordingEmbeddings).where(eq(recordingEmbeddings.recordingId, recordingId)));
}

export interface BrainCandidate {
  brainId: string;
  name: string;
  topic: string | null;
  type: "private" | "collective";
  score: number;
  /** Konsep gabungan brain itu yang paling mirip, bila ada. */
  concept: string | null;
  /** Rekaman lain di brain itu yang paling mirip, bila ada. */
  recording: string | null;
}

const candidateRow = z.object({
  brain_id: z.string(),
  name: z.string(),
  topic: z.string().nullable(),
  type: z.enum(["private", "collective"]),
  score: z.coerce.number(),
  concept: z.string().nullable(),
  recording: z.string().nullable(),
});

/**
 * Brain yang paling mirip dengan rekaman ini: hanya brain yang boleh disunting pengguna, bukan Main Brain, belum
 * memuat rekaman ini, dan belum pernah diterima atau ditolak untuknya. Kemiripan = kosinus tertinggi terhadap konsep
 * gabungan brain itu atau rekaman lain di dalamnya.
 */
export async function findBrainCandidates(databaseUrl: string, userId: string, recordingId: string): Promise<BrainCandidate[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (q) => q`
      with me as (select embedding from recording_embeddings where recording_id = ${recordingId}),
      ok as (
        select b.id, b.name, b.topic, b.type from brains b
        where b.type <> 'main' and can_edit_brain(b.id)
          and not recording_in_brain(${recordingId}, b.id)
          and not exists (select 1 from link_suggestions s
                          where s.recording_id = ${recordingId} and s.brain_id = b.id and s.status <> 'pending')
      ),
      concept_hits as (
        select c.brain_id, max(1 - (c.embedding <=> me.embedding)) as sim,
               (array_agg(c.name order by c.embedding <=> me.embedding))[1] as concept
        from concepts c, me
        where c.brain_id in (select id from ok) and c.embedding is not null
        group by c.brain_id
      ),
      recording_hits as (
        select br.brain_id, max(1 - (e.embedding <=> me.embedding)) as sim,
               (array_agg(r.title order by e.embedding <=> me.embedding))[1] as recording
        from brain_recordings br
        join recording_embeddings e on e.recording_id = br.recording_id
        join recordings r on r.id = br.recording_id, me
        where br.brain_id in (select id from ok) and br.recording_id <> ${recordingId}
        group by br.brain_id
      )
      select ok.id as brain_id, ok.name, ok.topic, ok.type,
             greatest(coalesce(ch.sim, 0), coalesce(rh.sim, 0)) as score, ch.concept, rh.recording
      from ok
      left join concept_hits ch on ch.brain_id = ok.id
      left join recording_hits rh on rh.brain_id = ok.id
      where greatest(coalesce(ch.sim, 0), coalesce(rh.sim, 0)) >= ${SUGGEST_THRESHOLD}
      order by score desc
      limit ${MAX_CANDIDATES}`,
  );
  return z
    .array(candidateRow)
    .parse(rows)
    .map((r) => ({
      brainId: r.brain_id,
      name: r.name,
      topic: r.topic,
      type: r.type,
      score: r.score,
      concept: r.concept,
      recording: r.recording,
    }));
}

/** Menyimpan saran yang terkait. Saran lama yang masih menunggu diperbarui; yang sudah diputuskan tidak disentuh. */
export async function saveSuggestions(
  databaseUrl: string,
  userId: string,
  recordingId: string,
  items: Array<{ brainId: string; score: number; topic: string; reason: string }>,
): Promise<void> {
  if (items.length === 0) return;
  await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(linkSuggestions)
      .values(items.map((i) => ({ ownerId: userId, recordingId, brainId: i.brainId, score: i.score, topic: i.topic, reason: i.reason })))
      .onConflictDoUpdate({
        target: [linkSuggestions.recordingId, linkSuggestions.brainId],
        set: { score: sql`excluded.score`, topic: sql`excluded.topic`, reason: sql`excluded.reason`, updatedAt: new Date() },
        setWhere: sql`${linkSuggestions.status} = 'pending'`,
      }),
  );
}

export interface Suggestion {
  id: string;
  brainId: string;
  brainName: string;
  brainType: "private" | "collective";
  topic: string;
  reason: string;
}

const suggestionRow = z.object({
  id: z.string(),
  brain_id: z.string(),
  brain_name: z.string(),
  brain_type: z.enum(["private", "collective"]),
  topic: z.string(),
  reason: z.string(),
});

/** Saran yang masih menunggu untuk sebuah rekaman, hanya milik pengguna dan hanya ke brain yang masih boleh ia sunting. */
export async function listSuggestions(databaseUrl: string, userId: string, recordingId: string): Promise<Suggestion[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (q) => q`select s.id, s.brain_id, b.name as brain_name, b.type as brain_type, s.topic, s.reason
             from link_suggestions s join brains b on b.id = s.brain_id
             where s.recording_id = ${recordingId} and s.status = 'pending'
               and can_edit_brain(b.id) and not recording_in_brain(${recordingId}, b.id)
             order by s.score desc`,
  );
  return z
    .array(suggestionRow)
    .parse(rows)
    .map((r) => ({ id: r.id, brainId: r.brain_id, brainName: r.brain_name, brainType: r.brain_type, topic: r.topic, reason: r.reason }));
}

/**
 * Menandai saran diterima atau ditolak. Menerima juga memasukkan rekaman ke brain itu, dalam transaksi yang sama:
 * bila memasukkan ditolak (mis. hak menyunting sudah dicabut), status saran ikut batal. `null` bila saran tidak ada
 * atau sudah diputuskan.
 */
export async function decideSuggestion(
  databaseUrl: string,
  userId: string,
  suggestionId: string,
  status: "accepted" | "rejected",
): Promise<{ recordingId: string; brainId: string } | null> {
  return withUser(databaseUrl, userId, async (tx) => {
    const [row] = await tx
      .update(linkSuggestions)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(linkSuggestions.id, suggestionId), eq(linkSuggestions.status, "pending")))
      .returning({ recordingId: linkSuggestions.recordingId, brainId: linkSuggestions.brainId });
    if (!row) return null;
    if (status === "accepted") {
      await tx.insert(brainRecordings).values({ brainId: row.brainId, recordingId: row.recordingId, addedBy: userId }).onConflictDoNothing();
    }
    return row;
  });
}
