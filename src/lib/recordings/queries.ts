import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import { summarySchema, type SummaryLayers } from "@/lib/pipeline/schemas";

/** Pembacaan untuk halaman (satu permintaan HTTP per kueri, tunduk pada Row Level Security). */

const statusSchema = z.enum(["uploading", "queued", "transcribing", "summarizing", "done", "failed"]);
export type RecordingStatus = z.infer<typeof statusSchema>;
const sessionSchema = z.enum(["learning", "interview", "meeting", "other"]);

const listRow = z.object({
  id: z.string(),
  title: z.string(),
  status: statusSchema,
  session_type: sessionSchema,
  duration_ms: z.number().nullable(),
  recorded_at: z.coerce.date(),
});

export interface RecordingListItem {
  id: string;
  title: string;
  status: RecordingStatus;
  sessionType: z.infer<typeof sessionSchema>;
  durationMs: number | null;
  recordedAt: string;
}

export async function listRecordings(databaseUrl: string, userId: string): Promise<RecordingListItem[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select id, title, status, session_type, duration_ms, recorded_at
                 from recordings order by created_at desc limit 100`,
  );
  return z
    .array(listRow)
    .parse(rows)
    .map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      sessionType: r.session_type,
      durationMs: r.duration_ms,
      recordedAt: r.recorded_at.toISOString(),
    }));
}

const detailRow = listRow.extend({
  progress: z.string().nullable(),
  error: z.string().nullable(),
  source: z.enum(["recorded", "uploaded"]),
  original_filename: z.string().nullable(),
});

const chunkRow = z.object({ seq: z.number(), start_ms: z.number(), end_ms: z.number().nullable() });
const segmentRow = z.object({
  seq: z.number(),
  start_ms: z.number(),
  end_ms: z.number(),
  text: z.string(),
  is_uncertain: z.boolean(),
});
const qualitySchema = z
  .object({
    skorMudahDipahami: z.number(),
    masalah: z.array(z.object({ jenis: z.string(), butir: z.string(), alasan: z.string() })),
    dropped: z.number().optional(),
    rewritten: z.boolean().optional(),
  })
  .nullable();
const summaryRow = z.object({ layers: z.unknown(), quality: z.unknown(), created_at: z.coerce.date() });

export interface RecordingDetail {
  recording: RecordingListItem & {
    progress: string | null;
    error: string | null;
    source: "recorded" | "uploaded";
    originalFilename: string | null;
  };
  chunks: Array<{ seq: number; startMs: number; endMs: number | null }>;
  segments: Array<{ seq: number; startMs: number; endMs: number; text: string; isUncertain: boolean }>;
  summary: { layers: SummaryLayers; quality: z.infer<typeof qualitySchema>; createdAt: string } | null;
}

export async function getRecordingDetail(
  databaseUrl: string,
  userId: string,
  recordingId: string,
): Promise<RecordingDetail | null> {
  const [recRows, chunkRows, segmentRows, summaryRows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select id, title, status, session_type, duration_ms, recorded_at, progress, error, source, original_filename
                   from recordings where id = ${recordingId}`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select seq, start_ms, end_ms from recording_chunks where recording_id = ${recordingId} order by seq`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select seq, start_ms, end_ms, coalesce(edited_text, text) as text, is_uncertain
                   from transcript_segments where recording_id = ${recordingId} order by seq`,
    ),
    // Fase 1: summary untuk Main Brain pemilik.
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select s.layers, s.quality, s.created_at
                   from summaries s join brains b on b.id = s.brain_id and b.type = 'main'
                   where s.recording_id = ${recordingId} limit 1`,
    ),
  ]);
  if (recRows.length === 0) return null;
  const r = detailRow.parse(recRows[0]);
  const summary = summaryRows[0] ? summaryRow.parse(summaryRows[0]) : null;
  const layers = summary ? summarySchema.safeParse(summary.layers) : null;
  return {
    recording: {
      id: r.id,
      title: r.title,
      status: r.status,
      sessionType: r.session_type,
      durationMs: r.duration_ms,
      recordedAt: r.recorded_at.toISOString(),
      progress: r.progress,
      error: r.error,
      source: r.source,
      originalFilename: r.original_filename,
    },
    chunks: z
      .array(chunkRow)
      .parse(chunkRows)
      .map((c) => ({ seq: c.seq, startMs: c.start_ms, endMs: c.end_ms })),
    segments: z
      .array(segmentRow)
      .parse(segmentRows)
      .map((s) => ({ seq: s.seq, startMs: s.start_ms, endMs: s.end_ms, text: s.text, isUncertain: s.is_uncertain })),
    summary:
      summary && layers?.success
        ? {
            layers: layers.data,
            quality: qualitySchema.catch(null).parse(summary.quality),
            createdAt: summary.created_at.toISOString(),
          }
        : null,
  };
}

export const STATUS_LABEL: Record<RecordingStatus, string> = {
  uploading: "Belum selesai diunggah",
  queued: "Menunggu giliran",
  transcribing: "Mentranskripsi",
  summarizing: "Menyusun ringkasan",
  done: "Selesai",
  failed: "Gagal",
};

export const SESSION_LABEL: Record<RecordingListItem["sessionType"], string> = {
  meeting: "Rapat",
  learning: "Pembelajaran",
  interview: "Interview",
  other: "Lainnya",
};
