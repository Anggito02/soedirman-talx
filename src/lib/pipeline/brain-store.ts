import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser, type UserTransaction } from "@/lib/db/client";
import { firstRow } from "@/lib/db/rows";
import { brains, brainSummaries } from "@/lib/db/schema";
import type { BrainSourceRecording } from "./prompts";
import { DEFAULT_PREFS, readPrefs, type SummaryPrefs } from "@/lib/prefs/schemas";
import { speakerSummarySchema, summarySchema, type BrainSummary } from "./schemas";
import { MAX_GLOSSARY_HINTS, type GlossaryEntry } from "@/lib/glossary/store";
import { conceptDocSchema, type ConceptDoc } from "@/lib/maps/edit-doc";

/** Akses database untuk summary tingkat brain, atas nama pemilik brain. */

/** Rekaman terbaru yang dipakai; lebih banyak dari ini tidak muat dalam satu permintaan AI. */
export const MAX_BRAIN_RECORDINGS = 30;

export interface BrainSource {
  name: string;
  topic: string | null;
  description: string | null;
  /** Dari yang terlama ke terbaru; nomor rujukan di hasil AI mengikuti urutan ini. */
  recordings: Array<BrainSourceRecording & { id: string }>;
  /** Waktu summary rekaman terbaru yang dipakai. */
  sourceAt: Date | null;
  /** Preferensi summary pemilik (dari Main Brain). */
  prefs: SummaryPrefs;
  /** Kamus istilah brain ini (docs/PLAN.md bagian 43). */
  kamus: GlossaryEntry[];
}

const brainRow = z.object({
  type: z.enum(["main", "private", "collective"]),
  name: z.string(),
  topic: z.string().nullable(),
  description: z.string().nullable(),
});
const recordingRow = z.object({
  id: z.string(),
  title: z.string(),
  session_type: z.enum(["learning", "interview", "meeting", "other"]),
  recorded_at: z.coerce.date(),
  layers: z.unknown(),
  summary_at: z.coerce.date(),
});

const speakerSourceRow = z.object({ recording_id: z.string(), speaker: z.number(), name: z.string().nullable(), summary: z.unknown() });

const memberRow = z.object({ id: z.string(), summary_at: z.coerce.date() });

/**
 * Summary rekaman yang dipakai summary brain: untuk Main dan Private Brain, summary Main Brain pemiliknya; untuk
 * Collective Brain, summary versi brain itu sendiri (aturan 7: tidak pernah dari Main Brain perorangan).
 */
const SOURCE_SUMMARY = `join brains tb on tb.id = br.brain_id
                   join summaries s on s.recording_id = r.id
                   join brains sb on sb.id = s.brain_id
                     and ((tb.type = 'collective' and sb.id = tb.id) or (tb.type <> 'collective' and sb.type = 'main'))`;

/**
 * Anggota yang akan dipakai summary brain, tanpa memuat isi summary-nya (ringan, untuk halaman dan
 * pengecekan awal). `null` bila brain tidak ada.
 */
export async function loadBrainMembership(
  databaseUrl: string,
  ownerId: string,
  brainId: string,
): Promise<{ recordingIds: string[]; sourceAt: Date | null } | null> {
  const [brainRows, rows] = await Promise.all([
    readAsUser(databaseUrl, ownerId, (sql) => sql`select 1 as ok from brains where id = ${brainId}`),
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select r.id, s.created_at as summary_at
                   from brain_recordings br
                   join recordings r on r.id = br.recording_id and r.status = 'done'
                   ${sql.unsafe(SOURCE_SUMMARY)}
                   where br.brain_id = ${brainId}
                   order by r.recorded_at desc
                   limit ${MAX_BRAIN_RECORDINGS}`,
    ),
  ]);
  if (brainRows.length === 0) return null;
  const members = z.array(memberRow).parse(rows);
  const sourceAt = members.reduce<Date | null>((max, m) => (max && max > m.summary_at ? max : m.summary_at), null);
  return { recordingIds: members.map((m) => m.id), sourceAt };
}

/** Bahan summary brain: summary Main Brain tiap rekaman yang selesai diproses. `null` bila brain tidak ada. */
export async function loadBrainSource(databaseUrl: string, ownerId: string, brainId: string): Promise<BrainSource | null> {
  const [brainRows, recordingRows, prefRows, glossaryRows, speakerRows] = await Promise.all([
    readAsUser(databaseUrl, ownerId, (sql) => sql`select type, name, topic, description from brains where id = ${brainId}`),
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select r.id, r.title, r.session_type, r.recorded_at, s.layers, s.created_at as summary_at
                   from brain_recordings br
                   join recordings r on r.id = br.recording_id and r.status = 'done'
                   ${sql.unsafe(SOURCE_SUMMARY)}
                   where br.brain_id = ${brainId}
                   order by r.recorded_at desc
                   limit ${MAX_BRAIN_RECORDINGS}`,
    ),
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select summary_prefs from brains where owner_id = ${ownerId} and type = 'main'`,
    ),
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select term, aliases, meaning from glossary_terms where brain_id = ${brainId}
                   order by updated_at desc limit ${MAX_GLOSSARY_HINTS}`,
    ),
    // Pokok tiap pembicara: anggota brain boleh membacanya (aturan 7). Disaring ke rekaman brain ini di bawah.
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select rs.recording_id, rs.speaker, rs.name, rs.summary
                   from recording_speakers rs
                   join brain_recordings br on br.recording_id = rs.recording_id and br.brain_id = ${brainId}
                   where rs.summary is not null
                   order by rs.recording_id, rs.speaker`,
    ),
  ]);
  const brain = firstRow(brainRow, brainRows);
  if (!brain) return null;
  const recordings = z
    .array(recordingRow)
    .parse(recordingRows)
    .flatMap((r) => {
      const layers = summarySchema.safeParse(r.layers);
      return layers.success
        ? [
            {
              id: r.id,
              title: r.title,
              sessionType: r.session_type,
              recordedOn: r.recorded_at.toISOString().slice(0, 10),
              layers: layers.data,
              summaryAt: r.summary_at,
            },
          ]
        : [];
    })
    .reverse();
  const speakersBy = new Map<string, Array<{ label: string; pokok: string[] }>>();
  for (const row of z.array(speakerSourceRow).parse(speakerRows)) {
    const summary = speakerSummarySchema.safeParse(row.summary);
    if (!summary.success || summary.data.pokok.length === 0) continue;
    const label = row.name ?? summary.data.nama ?? `Pembicara ${row.speaker + 1}`;
    const list = speakersBy.get(row.recording_id) ?? [];
    list.push({ label, pokok: summary.data.pokok.map((p) => p.teks) });
    speakersBy.set(row.recording_id, list);
  }
  const latest = recordings.reduce<Date | null>((max, r) => (max && max > r.summaryAt ? max : r.summaryAt), null);
  const { type, ...info } = brain;
  return {
    ...info,
    recordings: recordings.map((r) => ({
      id: r.id,
      title: r.title,
      sessionType: r.sessionType,
      recordedOn: r.recordedOn,
      layers: r.layers,
      pembicara: speakersBy.get(r.id) ?? [],
    })),
    kamus: z
      .array(z.object({ term: z.string(), aliases: z.array(z.string()).nullable(), meaning: z.string().nullable() }))
      .parse(glossaryRows)
      .map((g) => ({ term: g.term, aliases: g.aliases ?? [], meaning: g.meaning })),
    sourceAt: latest,
    // Aturan 7: Collective Brain tidak memakai preferensi pribadi siapa pun.
    prefs:
      type === "collective"
        ? DEFAULT_PREFS
        : readPrefs(z.object({ summary_prefs: z.unknown() }).safeParse(prefRows[0]).data?.summary_prefs),
  };
}

/**
 * Membersihkan turunan sebuah rekaman di semua brain sebelum rekaman itu dihapus pemiliknya: summary brain (dan
 * konteks AI-nya) yang memuatnya, keterkaitan konsepnya, dan konsep yang hanya berasal darinya. Lewat fungsi
 * database `forget_recording`, supaya ikut berlaku di Collective Brain tempat pemiliknya hanya `viewer`.
 */
export async function dropBrainSummariesFor(tx: UserTransaction, recordingId: string): Promise<void> {
  await tx.execute(sql`select forget_recording(${recordingId})`);
}

export type BrainSummaryPatch = Partial<{
  status: "processing" | "done" | "failed";
  error: string | null;
}>;

export async function updateBrainSummary(
  databaseUrl: string,
  ownerId: string,
  brainId: string,
  patch: BrainSummaryPatch,
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) =>
    tx.update(brainSummaries).set({ ...patch, updatedAt: new Date() }).where(eq(brainSummaries.brainId, brainId)),
  );
}

/** Menyimpan hasil, dan menulis `konteks` ke brain supaya dipakai sebagai konteks AI berikutnya (tahap 8). */
export async function saveBrainSummary(
  databaseUrl: string,
  ownerId: string,
  brainId: string,
  result: { layers: BrainSummary; recordingIds: string[]; sourceAt: Date | null; model: string },
): Promise<void> {
  await withUser(databaseUrl, ownerId, async (tx) => {
    await tx
      .update(brainSummaries)
      .set({
        status: "done",
        layers: result.layers,
        recordingIds: result.recordingIds,
        sourceAt: result.sourceAt,
        model: result.model,
        error: null,
        updatedAt: new Date(),
      })
      .where(eq(brainSummaries.brainId, brainId));
    await tx.update(brains).set({ contextSummary: result.layers.konteks, updatedAt: new Date() }).where(eq(brains.id, brainId));
  });
}

/**
 * Peta konsep rekaman yang sudah disunting (bagian 35, potongan 5), sebagai bahan penyatuan konsep brain. Untuk Main
 * dan Private Brain dipakai suntingan summary dasar (kunci Main Brain pemilik); untuk Collective Brain, suntingan versi
 * tim brain itu sendiri, sama seperti summary yang dipakai (aturan 7).
 */
export async function loadConceptEdits(
  databaseUrl: string,
  ownerId: string,
  brainId: string,
  recordingIds: string[],
): Promise<Map<string, ConceptDoc>> {
  if (recordingIds.length === 0) return new Map();
  const rows = await readAsUser(
    databaseUrl,
    ownerId,
    (sql) => sql`select e.recording_id, e.doc from map_edits e
                 where e.kind = 'concept' and e.edited_at is not null
                   and e.recording_id = any(${recordingIds}::uuid[])
                   and e.brain_id = case
                     when (select type from brains where id = ${brainId}) = 'collective' then ${brainId}::uuid
                     else (select id from brains where owner_id = ${ownerId} and type = 'main')
                   end`,
  );
  const result = new Map<string, ConceptDoc>();
  for (const row of z.array(z.object({ recording_id: z.string(), doc: z.unknown() })).parse(rows)) {
    const parsed = conceptDocSchema.safeParse(row.doc);
    if (parsed.success) result.set(row.recording_id, parsed.data);
  }
  return result;
}

const summaryStatusRow = z.object({ status: z.enum(["processing", "done", "failed"]), error: z.string().nullable() });

/** Status summary brain untuk dipantau halaman brain; `null` bila belum pernah disusun. */
export async function readBrainSummaryStatus(databaseUrl: string, userId: string, brainId: string) {
  const rows = await readAsUser(databaseUrl, userId, (sql) => sql`select status, error from brain_summaries where brain_id = ${brainId}`);
  return firstRow(summaryStatusRow, rows);
}

/**
 * Summary yang "sedang disusun" selama ini dianggap macet (lebih lama dari waktu terburuk workflow, sekitar 31 menit)
 * dan boleh dimulai ulang.
 */
const STALE_MS = 40 * 60_000;

/** Klaim atomik penyusunan summary brain: hanya satu permintaan yang menang bila dua klik datang bersamaan. */
export async function claimBrainSummary(databaseUrl: string, userId: string, brainId: string): Promise<boolean> {
  const claimed = await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(brainSummaries)
      .values({ brainId, status: "processing" })
      .onConflictDoUpdate({
        target: brainSummaries.brainId,
        set: { status: "processing", error: null, updatedAt: new Date() },
        setWhere: sql`${brainSummaries.status} <> 'processing' or ${brainSummaries.updatedAt} < ${new Date(Date.now() - STALE_MS)}`,
      })
      .returning({ brainId: brainSummaries.brainId }),
  );
  return claimed.length > 0;
}
