import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { AiUsage } from "@/lib/ai/types";
import { readAsUser, withUser } from "@/lib/db/client";
import {
  brains,
  extractions,
  recordingChunks,
  recordings,
  summaries,
  transcriptSegments,
  usageLog,
} from "@/lib/db/schema";
import type { PlacedSegment, SegmentRef } from "./parts";
import { extractionSchema, type Extraction, type QualityReport, type SummaryLayers } from "./schemas";
import type { SessionType } from "./prompts";

/**
 * Akses database untuk alur pemrosesan. Semua kueri berjalan atas nama pemilik rekaman lewat
 * `withUser`/`readAsUser`, jadi Row Level Security tetap berlaku di dalam Workflow.
 */

export interface JobChunk {
  seq: number;
  r2Key: string;
  mimeType: string;
  startMs: number;
  endMs: number | null;
}

export interface Job {
  recordingId: string;
  ownerId: string;
  title: string;
  sessionType: SessionType;
  languageHint: string | null;
  durationMs: number | null;
  chunks: JobChunk[];
  mainBrainId: string;
  brainSummary: string | null;
}

export async function loadJob(databaseUrl: string, ownerId: string, recordingId: string): Promise<Job> {
  return withUser(databaseUrl, ownerId, async (tx) => {
    const [rec] = await tx.select().from(recordings).where(eq(recordings.id, recordingId));
    if (!rec) throw new Error(`rekaman ${recordingId} tidak ditemukan untuk pemiliknya`);
    const chunks = await tx
      .select({
        seq: recordingChunks.seq,
        r2Key: recordingChunks.r2Key,
        mimeType: recordingChunks.mimeType,
        startMs: recordingChunks.startMs,
        endMs: recordingChunks.endMs,
      })
      .from(recordingChunks)
      .where(eq(recordingChunks.recordingId, recordingId))
      .orderBy(asc(recordingChunks.seq));
    const [main] = await tx
      .select({ id: brains.id, contextSummary: brains.contextSummary })
      .from(brains)
      .where(and(eq(brains.ownerId, ownerId), eq(brains.type, "main")));
    if (!main) throw new Error("Main Brain pemilik tidak ditemukan");
    return {
      recordingId,
      ownerId,
      title: rec.title,
      sessionType: rec.sessionType,
      languageHint: rec.languageHint,
      durationMs: rec.durationMs,
      chunks,
      mainBrainId: main.id,
      brainSummary: main.contextSummary,
    };
  });
}

export type RecordingPatch = Partial<{
  status: (typeof recordings.$inferSelect)["status"];
  progress: string | null;
  error: string | null;
  durationMs: number;
}>;

export async function updateRecording(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  patch: RecordingPatch,
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) => tx.update(recordings).set(patch).where(eq(recordings.id, recordingId)));
}

/** Mengganti transkrip satu potongan; aman diulang bila langkahnya dicoba lagi. */
export async function saveChunkSegments(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  chunkSeq: number,
  segments: PlacedSegment[],
): Promise<void> {
  await withUser(databaseUrl, ownerId, async (tx) => {
    await tx
      .delete(transcriptSegments)
      .where(and(eq(transcriptSegments.recordingId, recordingId), eq(transcriptSegments.chunkSeq, chunkSeq)));
    if (segments.length > 0) {
      await tx.insert(transcriptSegments).values(segments.map((s) => ({ ...s, recordingId })));
    }
    await tx
      .update(recordingChunks)
      .set({ transcribedAt: new Date() })
      .where(and(eq(recordingChunks.recordingId, recordingId), eq(recordingChunks.seq, chunkSeq)));
  });
}

const segmentRowSchema = z.object({
  seq: z.number(),
  start_ms: z.number(),
  end_ms: z.number(),
  text: z.string(),
  is_uncertain: z.boolean(),
});

export type LoadedSegment = SegmentRef & { isUncertain: boolean };

/** Transkrip rekaman (atau satu rentang nomor segmen), memakai teks suntingan bila ada. */
export async function loadSegments(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  range?: { fromSeq: number; toSeq: number },
): Promise<LoadedSegment[]> {
  const rows = await readAsUser(databaseUrl, ownerId, (sql) =>
    range
      ? sql`select seq, start_ms, end_ms, coalesce(edited_text, text) as text, is_uncertain
            from transcript_segments
            where recording_id = ${recordingId} and seq between ${range.fromSeq} and ${range.toSeq}
            order by seq`
      : sql`select seq, start_ms, end_ms, coalesce(edited_text, text) as text, is_uncertain
            from transcript_segments where recording_id = ${recordingId} order by seq`,
  );
  return z
    .array(segmentRowSchema)
    .parse(rows)
    .map((r) => ({ seq: r.seq, startMs: r.start_ms, endMs: r.end_ms, text: r.text, isUncertain: r.is_uncertain }));
}

export async function saveExtraction(
  databaseUrl: string,
  ownerId: string,
  row: { recordingId: string; partSeq: number; startMs: number; endMs: number; data: Extraction; model: string },
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) =>
    tx
      .insert(extractions)
      .values({ ...row, title: row.data.judul })
      .onConflictDoUpdate({
        target: [extractions.recordingId, extractions.partSeq],
        set: { title: row.data.judul, startMs: row.startMs, endMs: row.endMs, data: row.data, model: row.model },
      }),
  );
}

export async function loadExtractions(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
): Promise<Array<{ partSeq: number; startMs: number; data: Extraction }>> {
  const rows = await withUser(databaseUrl, ownerId, (tx) =>
    tx
      .select({ partSeq: extractions.partSeq, startMs: extractions.startMs, data: extractions.data })
      .from(extractions)
      .where(eq(extractions.recordingId, recordingId))
      .orderBy(asc(extractions.partSeq)),
  );
  return rows.map((r) => ({ ...r, data: extractionSchema.parse(r.data) }));
}

/** Hapus ekstraksi lama di luar jumlah bagian sekarang (bila transkrip berubah lalu diproses ulang). */
export async function pruneExtractions(databaseUrl: string, ownerId: string, recordingId: string, partCount: number) {
  await withUser(databaseUrl, ownerId, async (tx) => {
    const rows = await tx
      .select({ partSeq: extractions.partSeq })
      .from(extractions)
      .where(eq(extractions.recordingId, recordingId));
    for (const r of rows.filter((r) => r.partSeq >= partCount)) {
      await tx
        .delete(extractions)
        .where(and(eq(extractions.recordingId, recordingId), eq(extractions.partSeq, r.partSeq)));
    }
  });
}

export interface QualityNote extends QualityReport {
  /** Butir yang dibuang karena tidak punya sumber. */
  dropped: number;
  rewritten: boolean;
  promptVersion: string;
}

export async function saveSummary(
  databaseUrl: string,
  ownerId: string,
  row: {
    recordingId: string;
    brainId: string;
    layers: SummaryLayers;
    quality: QualityNote | null;
    model: string;
  },
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) =>
    tx
      .insert(summaries)
      .values(row)
      .onConflictDoUpdate({
        target: [summaries.recordingId, summaries.brainId],
        set: { layers: row.layers, quality: row.quality, model: row.model, createdAt: new Date() },
      }),
  );
}

export async function logUsage(
  databaseUrl: string,
  ownerId: string,
  entry: { recordingId: string; stage: string; model: string; usage?: AiUsage; audioMs?: number | null },
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) =>
    tx.insert(usageLog).values({
      ownerId,
      recordingId: entry.recordingId,
      stage: entry.stage,
      model: entry.model,
      neurons: entry.usage?.neurons ?? null,
      inputTokens: entry.usage?.inputTokens ?? null,
      outputTokens: entry.usage?.outputTokens ?? null,
      audioMs: entry.audioMs ?? null,
    }),
  );
}

/** Rentang nomor segmen yang sah untuk satu rekaman, untuk memeriksa rujukan sumber. */
export function seqSet(segments: Array<{ seq: number }>): Set<number> {
  return new Set(segments.map((s) => s.seq));
}


