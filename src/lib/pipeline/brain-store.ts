import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser, type UserTransaction } from "@/lib/db/client";
import { brains, brainSummaries } from "@/lib/db/schema";
import type { BrainSourceRecording } from "./prompts";
import { readPrefs, type SummaryPrefs } from "@/lib/prefs/schemas";
import { summarySchema, type BrainSummary } from "./schemas";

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
}

const brainRow = z.object({ name: z.string(), topic: z.string().nullable(), description: z.string().nullable() });
const recordingRow = z.object({
  id: z.string(),
  title: z.string(),
  recorded_at: z.coerce.date(),
  layers: z.unknown(),
  summary_at: z.coerce.date(),
});

const memberRow = z.object({ id: z.string(), summary_at: z.coerce.date() });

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
                   join summaries s on s.recording_id = r.id
                   join brains mb on mb.id = s.brain_id and mb.type = 'main'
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
  const [brainRows, recordingRows, prefRows] = await Promise.all([
    readAsUser(databaseUrl, ownerId, (sql) => sql`select name, topic, description from brains where id = ${brainId}`),
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select r.id, r.title, r.recorded_at, s.layers, s.created_at as summary_at
                   from brain_recordings br
                   join recordings r on r.id = br.recording_id and r.status = 'done'
                   join summaries s on s.recording_id = r.id
                   join brains mb on mb.id = s.brain_id and mb.type = 'main'
                   where br.brain_id = ${brainId}
                   order by r.recorded_at desc
                   limit ${MAX_BRAIN_RECORDINGS}`,
    ),
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select summary_prefs from brains where owner_id = ${ownerId} and type = 'main'`,
    ),
  ]);
  const brain = brainRow.safeParse(brainRows[0]);
  if (!brain.success) return null;
  const recordings = z
    .array(recordingRow)
    .parse(recordingRows)
    .flatMap((r) => {
      const layers = summarySchema.safeParse(r.layers);
      return layers.success
        ? [{ id: r.id, title: r.title, recordedOn: r.recorded_at.toISOString().slice(0, 10), layers: layers.data, summaryAt: r.summary_at }]
        : [];
    })
    .reverse();
  const latest = recordings.reduce<Date | null>((max, r) => (max && max > r.summaryAt ? max : r.summaryAt), null);
  return {
    ...brain.data,
    recordings: recordings.map((r) => ({ id: r.id, title: r.title, recordedOn: r.recordedOn, layers: r.layers })),
    sourceAt: latest,
    prefs: readPrefs(z.object({ summary_prefs: z.unknown() }).safeParse(prefRows[0]).data?.summary_prefs),
  };
}

/**
 * Menghapus summary brain (dan konteks AI-nya) yang disusun dari sebuah rekaman, dipanggil sebelum rekaman
 * dihapus supaya isinya tidak tertinggal. Pengguna bisa menyusunnya ulang dari rekaman yang tersisa.
 */
export async function dropBrainSummariesFor(tx: UserTransaction, recordingId: string): Promise<void> {
  const stale = await tx
    .delete(brainSummaries)
    .where(sql`${brainSummaries.recordingIds} @> ${JSON.stringify([recordingId])}::jsonb`)
    .returning({ brainId: brainSummaries.brainId });
  if (stale.length > 0) {
    await tx
      .update(brains)
      .set({ contextSummary: null })
      .where(inArray(brains.id, stale.map((r) => r.brainId)));
  }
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
