import { and, asc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import type { AiUsage } from "@/lib/ai/types";
import { readAsUser, withUser, type UserTransaction } from "@/lib/db/client";
import {
  brainRecordings,
  brains,
  extractions,
  recordingChunks,
  recordingSpeakers,
  recordings,
  summaries,
  transcriptSegments,
  usageLog,
} from "@/lib/db/schema";
import { takeTranscriptionTurn, type TranscriptionTurn } from "@/lib/quota/store";
import { glossaryEntries, type GlossaryEntry } from "@/lib/glossary/store";
import { readPrefs, type SummaryPrefs } from "@/lib/prefs/schemas";
import type { PlacedSegment, SegmentRef } from "./parts";
import {
  extractionSchema,
  summarySchema,
  type Extraction,
  type QualityReport,
  type SpeakerSummary,
  type SummaryLayers,
} from "./schemas";
import type { SessionType } from "./prompts";
import type { SummaryContextMode } from "./summary-context";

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
  sizeBytes: number;
}

export interface Job {
  recordingId: string;
  ownerId: string;
  title: string;
  sessionType: SessionType;
  languageHint: string | null;
  durationMs: number | null;
  layout: "standalone" | "stream";
  chunks: JobChunk[];
  mainBrainId: string;
  brainSummary: string | null;
  /** Istilah dari kamus brain yang memuat rekaman ini, untuk petunjuk transkripsi. */
  glossary: string[];
  /** Istilah kamus beserta ejaan lain dan artinya, untuk prompt AI (bagian 43). Kosong di instance lama. */
  kamus?: GlossaryEntry[];
  /** Preferensi summary pemilik (dari Main Brain). */
  prefs: SummaryPrefs;
  /** Summary sudah diminta; bila belum, rantai berhenti setelah transkripsi (docs/PLAN.md bagian 29). */
  summaryRequested: boolean;
  /** Rekaman masuk Main Brain; bila tidak, summary dasar disusun netral (docs/PLAN.md bagian 30). */
  inMainBrain: boolean;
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
        sizeBytes: recordingChunks.sizeBytes,
      })
      .from(recordingChunks)
      .where(eq(recordingChunks.recordingId, recordingId))
      .orderBy(asc(recordingChunks.seq));
    const [main] = await tx
      .select({ id: brains.id, contextSummary: brains.contextSummary, summaryPrefs: brains.summaryPrefs })
      .from(brains)
      .where(and(eq(brains.ownerId, ownerId), eq(brains.type, "main")));
    if (!main) throw new Error("Main Brain pemilik tidak ditemukan");
    const kamus = await glossaryEntries(tx, recordingId);
    const [membership] = await tx
      .select({ brainId: brainRecordings.brainId })
      .from(brainRecordings)
      .where(and(eq(brainRecordings.brainId, main.id), eq(brainRecordings.recordingId, recordingId)));
    return {
      recordingId,
      ownerId,
      title: rec.title,
      sessionType: rec.sessionType,
      languageHint: rec.languageHint,
      durationMs: rec.durationMs,
      layout: rec.layout,
      chunks,
      mainBrainId: main.id,
      brainSummary: main.contextSummary,
      glossary: kamus.map((e) => e.term),
      kamus,
      prefs: readPrefs(main.summaryPrefs),
      // Summary diminta saat dibuat (pengaturan "Buat summary otomatis") atau lewat tombol (docs/PLAN.md bagian 29).
      summaryRequested: rec.summaryRequestedAt !== null,
      inMainBrain: membership !== undefined,
    };
  });
}

export type RecordingPatch = Partial<{
  status: (typeof recordings.$inferSelect)["status"];
  progress: string | null;
  error: string | null;
  durationMs: number;
  resummaryPending: boolean;
}>;

export async function updateRecording(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  patch: RecordingPatch,
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) => tx.update(recordings).set(patch).where(eq(recordings.id, recordingId)));
}

/**
 * Mengganti transkrip satu potongan; aman diulang bila langkahnya dicoba lagi. Catatan pemakaian dan progres rekaman
 * ikut disimpan di transaksi yang sama, supaya satu potongan hanya memakai satu permintaan ke database (batas 50
 * permintaan keluar per pemanggilan, docs/PLAN.md bagian 26).
 */
export async function saveChunkSegments(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  chunkSeq: number,
  segments: PlacedSegment[],
  after: {
    usage: { stage: string; model: string; audioMs?: number | null };
    progress: string;
    /** Diisi bila potongan ini ditranskripsi cadangan Whisper karena Deepgram menolak akun (bagian 43). */
    transcriber?: string;
  },
): Promise<void> {
  await withUser(databaseUrl, ownerId, async (tx) => {
    await tx.insert(usageLog).values({
      ownerId,
      recordingId,
      stage: after.usage.stage,
      model: after.usage.model,
      audioMs: after.usage.audioMs ?? null,
    });
    await tx
      .update(recordings)
      .set({ progress: after.progress, ...(after.transcriber ? { transcriber: after.transcriber } : {}) })
      .where(eq(recordings.id, recordingId));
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
  speaker: z.number().nullable(),
});

export type LoadedSegment = SegmentRef & { isUncertain: boolean; speaker: number | null };

/** Transkrip rekaman (atau satu rentang nomor segmen), memakai teks suntingan bila ada. */
export async function loadSegments(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  range?: { fromSeq: number; toSeq: number },
): Promise<LoadedSegment[]> {
  const rows = await readAsUser(databaseUrl, ownerId, (sql) =>
    range
      ? sql`select seq, start_ms, end_ms, coalesce(edited_text, text) as text, is_uncertain, speaker
            from transcript_segments
            where recording_id = ${recordingId} and seq between ${range.fromSeq} and ${range.toSeq}
            order by seq`
      : sql`select seq, start_ms, end_ms, coalesce(edited_text, text) as text, is_uncertain, speaker
            from transcript_segments where recording_id = ${recordingId} order by seq`,
  );
  return z
    .array(segmentRowSchema)
    .parse(rows)
    .map((r) => ({
      seq: r.seq,
      startMs: r.start_ms,
      endMs: r.end_ms,
      text: r.text,
      isUncertain: r.is_uncertain,
      speaker: r.speaker,
    }));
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
  const rows = await readAsUser(
    databaseUrl,
    ownerId,
    (q) => q`select part_seq, start_ms, data from extractions where recording_id = ${recordingId} order by part_seq`,
  );
  return z
    .array(z.object({ part_seq: z.number(), start_ms: z.number(), data: extractionSchema }))
    .parse(rows)
    .map((r) => ({ partSeq: r.part_seq, startMs: r.start_ms, data: r.data }));
}

/**
 * Ekstraksi beberapa rekaman sekaligus dalam satu kueri, untuk bahan penyatuan konsep brain (docs/PLAN.md bagian 33,
 * potongan 2). Lewat Row Level Security pengguna; baris yang rusak dilewati.
 */
export async function loadExtractionsOf(databaseUrl: string, userId: string, recordingIds: string[]): Promise<Map<string, Extraction[]>> {
  const result = new Map<string, Extraction[]>();
  if (recordingIds.length === 0) return result;
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (q) => q`select recording_id, data from extractions where recording_id = any(${recordingIds}::uuid[]) order by recording_id, part_seq`,
  );
  for (const row of z.array(z.object({ recording_id: z.string(), data: z.unknown() })).parse(rows)) {
    const parsed = extractionSchema.safeParse(row.data);
    if (!parsed.success) continue;
    result.set(row.recording_id, [...(result.get(row.recording_id) ?? []), parsed.data]);
  }
  return result;
}

/** Hapus ekstraksi lama di luar jumlah bagian sekarang (bila transkrip berubah lalu diproses ulang). */
export async function pruneExtractions(databaseUrl: string, ownerId: string, recordingId: string, partCount: number) {
  await withUser(databaseUrl, ownerId, async (tx) => {
    await tx.delete(extractions).where(and(eq(extractions.recordingId, recordingId), gte(extractions.partSeq, partCount)));
  });
}

export interface QualityNote extends QualityReport {
  /** Butir yang dibuang karena tidak punya sumber. */
  dropped: number;
  rewritten: boolean;
  promptVersion: string;
  /** Konteks summary dasar: pribadi (Main Brain) atau netral (docs/PLAN.md bagian 30). */
  konteks: SummaryContextMode;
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
  entry: { recordingId: string | null; stage: string; model: string; usage?: AiUsage; audioMs?: number | null },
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

/** Lapis summary rekaman untuk brain tersebut, atau `null` bila belum ada atau tidak terbaca. */
export async function loadSummaryLayers(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  brainId: string,
): Promise<SummaryLayers | null> {
  const rows = await readAsUser(
    databaseUrl,
    ownerId,
    (sql) => sql`select layers from summaries where recording_id = ${recordingId} and brain_id = ${brainId}`,
  );
  const [row] = z.array(z.object({ layers: z.unknown() })).parse(rows);
  const parsed = row ? summarySchema.safeParse(row.layers) : null;
  return parsed?.success ? parsed.data : null;
}

/** Hasil yang sudah tersimpan, untuk menentukan unit berikutnya pada alur berantai (docs/PLAN.md bagian 26). */
export interface PipelineState {
  segmentCount: number;
  /** Potongan audio yang sudah punya segmen transkrip. */
  transcribedChunks: number[];
  hasSummary: boolean;
  hasKhusus: boolean;
}

/**
 * Collective Brain yang memuat rekaman ini tetapi belum punya versi summary (tidak ada `summary_jobs`): rekaman
 * dimasukkan ke sana sebelum selesai diproses, mis. dipilih saat mulai merekam (docs/PLAN.md bagian 26). Yang sudah
 * pernah disusun tidak diulang otomatis supaya proses ulang tidak menghabiskan jatah AI.
 */
export async function collectiveBrainsToBuild(db: string, owner: string, rec: string): Promise<string[]> {
  const rows = await readAsUser(
    db,
    owner,
    (sql) => sql`select br.brain_id from brain_recordings br join brains b on b.id = br.brain_id
                 where br.recording_id = ${rec} and b.type = 'collective'
                   and not exists (select 1 from summary_jobs j where j.recording_id = br.recording_id and j.brain_id = br.brain_id)`,
  );
  return z.array(z.object({ brain_id: z.string() })).parse(rows).map((r) => r.brain_id);
}

export async function loadPipelineState(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  mainBrainId: string,
): Promise<PipelineState> {
  const rows = await readAsUser(
    databaseUrl,
    ownerId,
    (sql) => sql`select
        (select count(*) from transcript_segments where recording_id = ${recordingId})::int as segment_count,
        coalesce((select array_agg(distinct chunk_seq) from transcript_segments where recording_id = ${recordingId}), '{}') as chunks,
        exists (select 1 from summaries where recording_id = ${recordingId} and brain_id = ${mainBrainId}) as has_summary,
        coalesce((select layers ? 'khusus' from summaries where recording_id = ${recordingId} and brain_id = ${mainBrainId}), false) as has_khusus`,
  );
  const [row] = z
    .array(
      z.object({
        segment_count: z.number().int(),
        chunks: z.array(z.number().int()),
        has_summary: z.boolean(),
        has_khusus: z.boolean(),
      }),
    )
    .parse(rows);
  return {
    segmentCount: row.segment_count,
    transcribedChunks: row.chunks,
    hasSummary: row.has_summary,
    hasKhusus: row.has_khusus,
  };
}

/**
 * Hanya nomor segmen transkrip, untuk memeriksa rujukan sumber. Jauh lebih ringan dari `loadSegments` pada rekaman
 * berjam-jam (ribuan segmen) karena teksnya tidak ikut diambil.
 */
export async function loadSegmentSeqs(databaseUrl: string, ownerId: string, recordingId: string): Promise<Set<number>> {
  const rows = await readAsUser(
    databaseUrl,
    ownerId,
    (sql) => sql`select seq from transcript_segments where recording_id = ${recordingId}`,
  );
  return new Set(z.array(z.object({ seq: z.number().int() })).parse(rows).map((r) => r.seq));
}

export function seqSet(segments: Array<{ seq: number }>): Set<number> {
  return new Set(segments.map((s) => s.seq));
}

/**
 * Mengganti seluruh transkrip rekaman sekaligus (transkripsi satu aliran) dan mencatat pembicaranya.
 * Nama pembicara yang sudah diberikan pengguna dipertahankan.
 */
export async function replaceTranscript(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  segments: PlacedSegment[],
): Promise<void> {
  await withUser(databaseUrl, ownerId, async (tx) => {
    await tx.delete(transcriptSegments).where(eq(transcriptSegments.recordingId, recordingId));
    // Batasi ukuran satu INSERT untuk rekaman panjang.
    for (let i = 0; i < segments.length; i += 500) {
      await tx.insert(transcriptSegments).values(segments.slice(i, i + 500).map((s) => ({ ...s, recordingId })));
    }
    await syncSpeakers(tx, recordingId);
    await tx.update(recordingChunks).set({ transcribedAt: new Date() }).where(eq(recordingChunks.recordingId, recordingId));
  });
}

type Tx = UserTransaction;

/**
 * Menyamakan daftar pembicara dengan transkrip: pembicara baru ditambahkan, yang tidak lagi muncul
 * dihapus. Nama yang sudah diberikan pengguna untuk pembicara yang tetap ada tidak berubah.
 */
async function syncSpeakers(tx: Tx, recordingId: string): Promise<void> {
  await tx.execute(sql`
    delete from recording_speakers
    where recording_id = ${recordingId}
      and speaker not in (
        select speaker from transcript_segments where recording_id = ${recordingId} and speaker is not null
      )`);
  await tx.execute(sql`
    insert into recording_speakers (recording_id, speaker)
    select distinct recording_id, speaker from transcript_segments
    where recording_id = ${recordingId} and speaker is not null
    on conflict do nothing`);
}

/**
 * Memadatkan nomor pembicara menjadi 0, 1, 2, ... dengan urutan tetap. Aman diulang: pemetaan yang sama
 * dijalankan lagi menghasilkan nomor yang sama.
 */
export async function compactSpeakers(databaseUrl: string, ownerId: string, recordingId: string): Promise<void> {
  await withUser(databaseUrl, ownerId, async (tx) => {
    const before = await tx.execute(sql`
      select speaker from recording_speakers where recording_id = ${recordingId} order by speaker`);
    await tx.execute(sql`
      update transcript_segments t set speaker = m.n - 1
      from (
        select speaker, dense_rank() over (order by speaker) as n
        from (select distinct speaker from transcript_segments where recording_id = ${recordingId} and speaker is not null) d
      ) m
      where t.recording_id = ${recordingId} and t.speaker = m.speaker
        and t.speaker is distinct from m.n - 1`);
    const after = await tx.execute(sql`
      select distinct speaker from transcript_segments where recording_id = ${recordingId} and speaker is not null order by speaker`);
    // Nama yang diberikan pengguna hanya dipertahankan bila himpunan pembicaranya sama persis dengan
    // sebelumnya. Bila tidak (rekaman diproses ulang dan penomorannya berubah), nama itu bisa menempel ke
    // orang yang salah, jadi dikosongkan; ringkasan per pembicara disusun ulang oleh pipeline.
    const same =
      before.rows.length === after.rows.length && before.rows.every((r, i) => r.speaker === after.rows[i].speaker);
    if (!same && before.rows.length > 0) {
      await tx.execute(sql`update recording_speakers set name = null, summary = null where recording_id = ${recordingId}`);
    }
    await syncSpeakers(tx, recordingId);
  });
}

/** Dipakai setelah transkripsi per potongan. */
export async function recordSpeakers(databaseUrl: string, ownerId: string, recordingId: string): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) => syncSpeakers(tx, recordingId));
}

export async function loadSpeakers(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
): Promise<Array<{ speaker: number; name: string | null; summary: unknown }>> {
  const rows = await readAsUser(
    databaseUrl,
    ownerId,
    (q) => q`select speaker, name, summary from recording_speakers where recording_id = ${recordingId} order by speaker`,
  );
  return z.array(z.object({ speaker: z.number(), name: z.string().nullable(), summary: z.unknown() })).parse(rows);
}

export async function saveSpeakerSummary(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  speaker: number,
  summary: SpeakerSummary | null,
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) =>
    tx
      .update(recordingSpeakers)
      .set({ summary })
      .where(and(eq(recordingSpeakers.recordingId, recordingId), eq(recordingSpeakers.speaker, speaker))),
  );
}

/** Progres rekaman yang menunggu rekaman lain milik pengguna yang sama (docs/PLAN.md bagian 39). */
export const WAITING_TURN = "Menunggu rekaman lain selesai ditranskripsi";

/**
 * Menandai rekaman mulai ditranskripsi bila gilirannya tiba dan batas audio harian belum tercapai. Rekaman yang masih
 * menunggu ikut diperbarui, supaya tidak dianggap macet.
 */
export async function startTranscription(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  transcriber: string,
  options: { resumed: boolean },
): Promise<TranscriptionTurn> {
  return withUser(databaseUrl, ownerId, async (tx) => {
    const turn = await takeTranscriptionTurn(tx, ownerId, recordingId, options);
    if (turn === "start" || turn === "wait") {
      await tx
        .update(recordings)
        .set(
          turn === "start"
            ? { transcriber, status: "transcribing", progress: "Mentranskripsi", error: null }
            : { status: "queued", progress: WAITING_TURN, error: null },
        )
        .where(eq(recordings.id, recordingId));
    }
    return turn;
  });
}
