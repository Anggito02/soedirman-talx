import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import { firstRow } from "@/lib/db/rows";
import { likePattern, offsetOf, pageCount, RECORDINGS_PER_PAGE, type Page } from "@/lib/paging";
import { RECORDING_STATUSES, type RecordingStatus } from "@/lib/recordings/status";
import { extractionSchema, speakerSummarySchema, summarySchema, type Extraction, type SpeakerSummary, type SummaryLayers } from "@/lib/pipeline/schemas";

/** Pembacaan untuk halaman (satu permintaan HTTP per kueri, tunduk pada Row Level Security). */

const statusSchema = z.enum(RECORDING_STATUSES);
export type { RecordingStatus };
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

const countRow = z.object({ n: z.coerce.number() });

/**
 * Rekaman milik pengguna, terbaru lebih dulu, satu halaman (docs/PLAN.md bagian 32). `query` mencari di judul
 * (`ilike`, berindeks trigram). Hitungan dan isi halaman berjalan bersamaan.
 */
export async function listRecordings(
  databaseUrl: string,
  userId: string,
  { query, page }: { query: string | null; page: number },
): Promise<Page<RecordingListItem>> {
  const pattern = query ? likePattern(query) : null;
  const [countRows, rows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select count(*) as n from recordings
                   where owner_id = current_setting('app.user_id', true)
                     and (${pattern}::text is null or title ilike ${pattern})`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select id, title, status, session_type, duration_ms, recorded_at
                   from recordings
                   where owner_id = current_setting('app.user_id', true)
                     and (${pattern}::text is null or title ilike ${pattern})
                   order by created_at desc, id desc
                   limit ${RECORDINGS_PER_PAGE} offset ${offsetOf(page, RECORDINGS_PER_PAGE)}`,
    ),
  ]);
  const total = countRow.parse(countRows[0]).n;
  return {
    total,
    page,
    pageCount: pageCount(total, RECORDINGS_PER_PAGE),
    items: z
      .array(listRow)
      .parse(rows)
      .map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        sessionType: r.session_type,
        durationMs: r.duration_ms,
        recordedAt: r.recorded_at.toISOString(),
      })),
  };
}

const headerRow = listRow.extend({
  progress: z.string().nullable(),
  error: z.string().nullable(),
  source: z.enum(["recorded", "uploaded"]),
  original_filename: z.string().nullable(),
  layout: z.enum(["standalone", "stream"]),
  mine: z.boolean(),
  has_summary: z.boolean(),
  client_name: z.string().nullable(),
  whisper_fallback: z.boolean(),
});

export interface RecordingHeader {
  id: string;
  title: string;
  status: RecordingStatus;
  sessionType: z.infer<typeof sessionSchema>;
  durationMs: number | null;
  recordedAt: string;
  progress: string | null;
  error: string | null;
  source: "recorded" | "uploaded";
  originalFilename: string | null;
  layout: "standalone" | "stream";
  mine: boolean;
  /** Summary dasar (Main Brain pemilik) sudah ada. */
  hasSummary: boolean;
  /** Nama aplikasi Open API yang membuat rekaman ini (docs/PLAN.md bagian 41.3); `null` untuk rekaman dari web. */
  clientName: string | null;
  /** Bahasa Indonesia ditranskripsi Whisper karena Deepgram menolak akun: tanpa pemisahan pembicara (bagian 43). */
  whisperFallback: boolean;
}

/**
 * Data ringan untuk bagian atas halaman rekaman, tanpa transkrip (docs/PLAN.md bagian 32): judul, status, keterangan,
 * dan ada-tidaknya summary. Isi lengkap dimuat terpisah lewat `getRecordingContent`.
 */
export async function getRecordingHeader(databaseUrl: string, userId: string, recordingId: string): Promise<RecordingHeader | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select r.id, r.title, r.status, r.session_type, r.duration_ms, r.recorded_at, r.progress, r.error, r.source,
                        r.original_filename, r.layout, r.owner_id = current_setting('app.user_id', true) as mine,
                        exists (select 1 from summaries s join brains b on b.id = s.brain_id and b.type = 'main'
                                where s.recording_id = r.id) as has_summary,
                        case when r.client_id is not null then api_client_name(r.client_id) end as client_name,
                        (coalesce(r.transcriber, '') like '%whisper%'
                          and coalesce(r.language_hint, '') not in ('jv', 'su')) as whisper_fallback
                 from recordings r where r.id = ${recordingId}`,
  );
  if (rows.length === 0) return null;
  const r = headerRow.parse(rows[0]);
  return {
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
    layout: r.layout,
    mine: r.mine,
    hasSummary: r.has_summary,
    clientName: r.client_name,
    whisperFallback: r.whisper_fallback,
  };
}

const chunkRow = z.object({ seq: z.number(), start_ms: z.number(), end_ms: z.number().nullable() });
const segmentRow = z.object({
  seq: z.number(),
  start_ms: z.number(),
  end_ms: z.number(),
  text: z.string(),
  is_uncertain: z.boolean(),
  speaker: z.number().nullable(),
});
const speakerRow = z.object({ speaker: z.number(), name: z.string().nullable(), summary: z.unknown() });
const recapRow = z.object({
  status: z.enum(["processing", "done", "failed"]),
  duration_ms: z.number().nullable(),
  error: z.string().nullable(),
  summary_at: z.coerce.date().nullable(),
  updated_at: z.coerce.date(),
});

export interface SpeakerInfo {
  speaker: number;
  name: string | null;
  summary: SpeakerSummary | null;
}

export interface RecapInfo {
  status: "processing" | "done" | "failed";
  durationMs: number | null;
  error: string | null;
  /** Summary sudah berubah sejak rekap dibuat. */
  outdated: boolean;
  updatedAt: string;
}
const qualitySchema = z
  .object({
    skorMudahDipahami: z.number(),
    masalah: z.array(z.object({ jenis: z.string(), butir: z.string(), alasan: z.string() })),
    dropped: z.number().optional(),
    rewritten: z.boolean().optional(),
    // Konteks summary dasar (docs/PLAN.md bagian 30); summary lama tidak mencatatnya.
    konteks: z.enum(["pribadi", "netral"]).optional(),
  })
  .nullable();
const summaryRow = z.object({ layers: z.unknown(), quality: z.unknown(), created_at: z.coerce.date() });

export interface RecordingChunk {
  seq: number;
  startMs: number;
  endMs: number | null;
}

/** Isi rekaman selain baris rekamannya sendiri (`getRecordingHeader`) dan potongan audionya (`listChunks`). */
export interface RecordingContent {
  segments: Array<{
    seq: number;
    startMs: number;
    endMs: number;
    text: string;
    isUncertain: boolean;
    speaker: number | null;
  }>;
  speakers: SpeakerInfo[];
  summary: { layers: SummaryLayers; quality: z.infer<typeof qualitySchema>; createdAt: string } | null;
  recap: RecapInfo | null;
}

/** Potongan audio rekaman untuk pemutar, dimuat bersama bagian atas halaman (docs/PLAN.md bagian 32). */
export async function listChunks(databaseUrl: string, userId: string, recordingId: string): Promise<RecordingChunk[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select seq, start_ms, end_ms from recording_chunks where recording_id = ${recordingId} order by seq`,
  );
  return z
    .array(chunkRow)
    .parse(rows)
    .map((c) => ({ seq: c.seq, startMs: c.start_ms, endMs: c.end_ms }));
}

/**
 * Ekstraksi per bagian rekaman, bahan peta konsep berawan (docs/PLAN.md bagian 33). Ekstraksi netral, jadi terbaca
 * pemilik dan anggota Collective Brain yang memuat rekaman itu (RLS `extractions`). Baris yang rusak dilewati.
 */
export async function listExtractions(databaseUrl: string, userId: string, recordingId: string): Promise<Extraction[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select data from extractions where recording_id = ${recordingId} order by part_seq`,
  );
  return z
    .array(z.object({ data: z.unknown() }))
    .parse(rows)
    .flatMap((r) => {
      const parsed = extractionSchema.safeParse(r.data);
      return parsed.success ? [parsed.data] : [];
    });
}

/** Satu ucapan di tab Pembicara; teksnya sudah memakai koreksi. */
export interface SpeakerLine {
  seq: number;
  startMs: number;
  text: string;
}

const speakerLineRow = z.object({ seq: z.number(), start_ms: z.number(), text: z.string() });

/**
 * Ucapan satu pembicara, dimuat baru saat tab Pembicara dibuka supaya transkrip tidak terkirim dua kali bersama
 * halaman (docs/PLAN.md bagian 40). Yang tidak boleh dibaca pengguna kosong (Row Level Security).
 */
export async function listSpeakerLines(databaseUrl: string, userId: string, recordingId: string, speaker: number): Promise<SpeakerLine[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select seq, start_ms, coalesce(edited_text, text) as text from transcript_segments
                 where recording_id = ${recordingId} and speaker = ${speaker} order by seq`,
  );
  return z
    .array(speakerLineRow)
    .parse(rows)
    .map((r) => ({ seq: r.seq, startMs: r.start_ms, text: r.text }));
}

/** Transkrip, summary dasar, pembicara, dan rekap. Yang tidak boleh dibaca pengguna kosong (Row Level Security). */
export async function getRecordingContent(databaseUrl: string, userId: string, recordingId: string): Promise<RecordingContent> {
  const [segmentRows, summaryRows, speakerRows, recapRows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select seq, start_ms, end_ms, coalesce(edited_text, text) as text, is_uncertain, speaker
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
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select speaker, name, summary from recording_speakers
                   where recording_id = ${recordingId} order by speaker`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select status, duration_ms, error, summary_at, updated_at from recaps
                   where recording_id = ${recordingId}`,
    ),
  ]);
  const summary = summaryRows[0] ? summaryRow.parse(summaryRows[0]) : null;
  const layers = summary ? summarySchema.safeParse(summary.layers) : null;
  return {
    segments: z
      .array(segmentRow)
      .parse(segmentRows)
      .map((s) => ({
        seq: s.seq,
        startMs: s.start_ms,
        endMs: s.end_ms,
        text: s.text,
        isUncertain: s.is_uncertain,
        speaker: s.speaker,
      })),
    speakers: z
      .array(speakerRow)
      .parse(speakerRows)
      .map((row) => ({
        speaker: row.speaker,
        name: row.name,
        summary: row.summary ? (speakerSummarySchema.safeParse(row.summary).data ?? null) : null,
      })),
    summary:
      summary && layers?.success
        ? {
            layers: layers.data,
            quality: qualitySchema.catch(null).parse(summary.quality),
            createdAt: summary.created_at.toISOString(),
          }
        : null,
    recap: recapRows[0] ? toRecap(recapRow.parse(recapRows[0]), summary?.created_at ?? null) : null,
  };
}

function toRecap(row: z.infer<typeof recapRow>, summaryAt: Date | null): RecapInfo {
  return {
    status: row.status,
    durationMs: row.duration_ms,
    error: row.error,
    outdated: Boolean(summaryAt && row.summary_at && summaryAt.getTime() > row.summary_at.getTime()),
    updatedAt: row.updated_at.toISOString(),
  };
}

export const STATUS_LABEL: Record<RecordingStatus, string> = {
  uploading: "Belum selesai di-upload",
  queued: "Menunggu giliran",
  transcribing: "Mentranskripsi",
  summarizing: "Menyusun ringkasan",
  done: "Selesai",
  failed: "Gagal",
  transcribed: "Transkrip siap",
};

export const SESSION_LABEL: Record<RecordingListItem["sessionType"], string> = {
  meeting: "Rapat",
  learning: "Pembelajaran",
  interview: "Interview",
  other: "Lainnya",
};

const versionRow = z.object({ layers: z.unknown(), created_at: z.coerce.date() });
const jobRow = z.object({ status: z.enum(["processing", "done", "failed"]), error: z.string().nullable() });

export interface BrainVersion {
  /** Summary rekaman versi brain ini, bila sudah disusun. */
  summary: { layers: SummaryLayers; createdAt: string } | null;
  job: { status: "processing" | "done" | "failed"; error: string | null } | null;
}

/** Summary sebuah rekaman versi brain selain Main Brain (tahap 6 per brain), beserta status penyusunannya. */
export async function getBrainVersion(
  databaseUrl: string,
  userId: string,
  recordingId: string,
  brainId: string,
): Promise<BrainVersion> {
  const [summaryRows, jobRows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select layers, created_at from summaries where recording_id = ${recordingId} and brain_id = ${brainId}`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select status, error from summary_jobs where recording_id = ${recordingId} and brain_id = ${brainId}`,
    ),
  ]);
  const row = firstRow(versionRow, summaryRows);
  const layers = row ? summarySchema.safeParse(row.layers) : null;
  return {
    summary: row && layers?.success ? { layers: layers.data, createdAt: row.created_at.toISOString() } : null,
    job: firstRow(jobRow, jobRows),
  };
}
