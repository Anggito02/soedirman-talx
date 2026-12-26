import { and, count, eq, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { firstRow } from "@/lib/db/rows";
import { brainRecordings, profiles, recordingChunks, recordings, recordingSpeakers } from "@/lib/db/schema";
import { dropBrainSummariesFor } from "@/lib/pipeline/brain-store";
import { takeRecordingQuota } from "@/lib/quota/store";
import { MAX_FILE_BYTES, type SessionTypeValue } from "./limits";
import { STALE_MINUTES, WORKING_STATUSES } from "./status";

/** Kueri rekaman untuk rute API, atas nama pengguna (Row Level Security). Pembacaan untuk halaman ada di `queries.ts`. */

export interface CreateRecordingInput {
  title: string;
  sessionType: SessionTypeValue;
  source: "recorded" | "uploaded";
  languageHint: "id" | "jv" | "su" | null;
  originalFilename: string | null;
  recordedAt: Date | null;
  layout: "standalone" | "stream";
  mainBrainId: string;
  /** Masuk Main Brain pemiliknya (docs/PLAN.md bagian 30). */
  inMainBrain: boolean;
  /** Brain tambahan (bagian 26). */
  brainIds: string[];
  /** Override pengaturan auto-summary pengguna untuk rekaman ini (misalnya dari Open API). */
  autoSummary?: boolean;
  /** Rekaman dari aplikasi Open API (docs/PLAN.md bagian 41.3): aplikasinya dan kunci idempotennya. */
  client?: { id: string; requestId: string | null };
}

/** Jatah harian aplikasi Open API sudah habis (docs/PLAN.md bagian 41.3). */
export class AppQuotaExceeded extends Error {}

/** Membuat rekaman kosong dan keanggotaan brain-nya. `null` bila batas harian sudah tercapai (bagian 39). */
export async function insertRecording(databaseUrl: string, userId: string, input: CreateRecordingInput): Promise<string | null> {
  return withUser(databaseUrl, userId, async (tx) => {
    const client = input.client;
    // Percobaan ulang dengan kunci yang sama mengembalikan rekaman yang sudah dibuat, tanpa memakai jatah lagi. Kunci
    // transaksi membuat percobaan serentak menunggu yang pertama, jadi tidak ada pelanggaran indeks unik.
    if (client?.requestId) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`api-idem:${client.id}:${userId}:${client.requestId}`}, 0))`);
      const [existing] = await tx
        .select({ id: recordings.id })
        .from(recordings)
        .where(and(eq(recordings.clientId, client.id), eq(recordings.clientRequestId, client.requestId), eq(recordings.ownerId, userId)));
      if (existing) return existing.id;
    }
    if (!(await takeRecordingQuota(tx, userId))) return null;
    // Jatah aplikasi diambil sesudah jatah pengguna: bila habis, galatnya membatalkan transaksi, jadi jatah pengguna ikut
    // kembali. Penghitungnya atomik dan tidak berkurang saat rekaman dihapus (migrasi 0044).
    if (client) {
      const taken = await tx.execute(sql`select api_client_take_quota(${client.id}::uuid) as ok`);
      if (!z.object({ ok: z.boolean() }).parse(taken.rows[0]).ok) throw new AppQuotaExceeded();
    }
    // Summary langsung diminta hanya bila "Buat summary otomatis" menyala (docs/PLAN.md bagian 29). Kolomnya selalu
    // diisi di sini, karena bawaan kolom (now()) hanya untuk rekaman dari kode lama.
    const [profile] = await tx.select({ autoSummary: profiles.autoSummary }).from(profiles).where(eq(profiles.id, userId));
    const wantSummary = input.autoSummary ?? profile?.autoSummary ?? false;
    const [row] = await tx
      .insert(recordings)
      .values({
        ownerId: userId,
        title: input.title,
        sessionType: input.sessionType,
        source: input.source,
        languageHint: input.languageHint,
        originalFilename: input.originalFilename,
        layout: input.layout,
        clientId: client?.id ?? null,
        clientRequestId: client?.requestId ?? null,
        summaryRequestedAt: wantSummary ? new Date() : null,
        ...(input.recordedAt ? { recordedAt: input.recordedAt } : {}),
      })
      .returning({ id: recordings.id });
    // Brain pilihan yang tidak boleh disunting (aturan 4) atau sudah dihapus dilewati, supaya rekaman tetap bisa
    // dimulai. Rekaman boleh tidak masuk brain mana pun.
    const requested = [...new Set(input.brainIds)].filter((b) => b !== input.mainBrainId);
    const allowed = requested.length
      ? z
          .array(z.object({ id: z.string() }))
          .parse(
            (
              await tx.execute(sql`select b.id from brains b
                                   where b.id in (${sql.join(requested.map((b) => sql`${b}::uuid`), sql`, `)})
                                     and b.type <> 'main' and brain_role(b.id) in ('owner', 'editor')`)
            ).rows,
          )
          .map((r) => r.id)
      : [];
    const targets = [...(input.inMainBrain ? [input.mainBrainId] : []), ...allowed];
    if (targets.length > 0) {
      await tx.insert(brainRecordings).values(targets.map((brainId) => ({ brainId, recordingId: row.id, addedBy: userId })));
    }
    return row.id;
  });
}

/** Menandai unggahan selesai. Hanya rekaman yang masih "uploading" yang berpindah; permintaan ganda tidak memulai dua alur. */
export async function finishUpload(
  databaseUrl: string,
  userId: string,
  recordingId: string,
  durationMs: number | null,
): Promise<"empty" | "too-large" | "started" | "not-uploading"> {
  return withUser(databaseUrl, userId, async (tx) => {
    const [{ chunks, bytes }] = await tx
      .select({ chunks: count(), bytes: sql<number>`coalesce(sum(${recordingChunks.sizeBytes}), 0)::float8`.mapWith(Number) })
      .from(recordingChunks)
      .where(eq(recordingChunks.recordingId, recordingId));
    if (chunks === 0) return "empty";
    // Tidak pernah tercapai lewat aplikasi (4 jam audio paling besar ±250 MB); menahan unggahan yang dibuat sendiri.
    if (bytes > MAX_FILE_BYTES) return "too-large";
    const updated = await tx
      .update(recordings)
      .set({ status: "queued", progress: "Menunggu giliran", error: null, ...(durationMs ? { durationMs } : {}) })
      .where(and(eq(recordings.id, recordingId), eq(recordings.status, "uploading")))
      .returning({ id: recordings.id });
    return updated.length === 1 ? "started" : "not-uploading";
  });
}

/** Mengembalikan rekaman yang gagal atau macet ke antrean. `null` bila rekaman tidak gagal dan tidak macet. */
export async function requeueRecording(
  databaseUrl: string,
  userId: string,
  recordingId: string,
): Promise<{ resummaryPending: boolean } | null> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(recordings)
      .set({ status: "queued", progress: "Menunggu giliran", error: null })
      .where(
        and(
          eq(recordings.id, recordingId),
          or(
            eq(recordings.status, "failed"),
            and(
              inArray(recordings.status, [...WORKING_STATUSES]),
              lt(recordings.updatedAt, sql`now() - make_interval(mins => ${STALE_MINUTES})`),
            ),
          ),
        ),
      )
      .returning({ resummaryPending: recordings.resummaryPending }),
  );
  return row ?? null;
}

const progressRow = z.object({ status: z.string(), progress: z.string().nullable(), error: z.string().nullable(), stale: z.boolean() });

/** Status pemrosesan; `stale` berarti macet. Satu permintaan HTTP, karena halaman memanggilnya tiap 5 detik. */
export async function readProgress(databaseUrl: string, userId: string, recordingId: string): Promise<z.infer<typeof progressRow> | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select status, progress, error,
                        status in ('queued', 'transcribing', 'summarizing')
                          and updated_at < now() - make_interval(mins => ${STALE_MINUTES}) as stale
                 from recordings where id = ${recordingId}`,
  );
  return firstRow(progressRow, rows);
}

const ownRow = z.object({ status: z.string(), layout: z.string(), client_id: z.string().nullable() });

/** Status dan tata letak rekaman milik pengguna sendiri; `null` juga untuk rekaman yang hanya dibagikan kepadanya. */
export async function readOwnRecording(databaseUrl: string, userId: string, recordingId: string): Promise<z.infer<typeof ownRow> | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select status, layout, client_id from recordings where id = ${recordingId} and owner_id = ${userId}`,
  );
  return firstRow(ownRow, rows);
}

/** Menghapus baris rekaman dan semua turunannya di database. `false` bila rekaman tidak ada atau bukan miliknya. */
export async function deleteRecordingRow(databaseUrl: string, userId: string, recordingId: string): Promise<boolean> {
  const deleted = await withUser(databaseUrl, userId, async (tx) => {
    // Turunan di semua brain (summary brain, konsep yang hanya berasal dari rekaman ini) dibersihkan lebih dulu.
    await dropBrainSummariesFor(tx, recordingId);
    return tx.delete(recordings).where(eq(recordings.id, recordingId)).returning({ id: recordings.id });
  });
  return deleted.length > 0;
}

export interface AudioFile {
  key: string;
  mime: string;
  size: number;
}

const audioRow = z.object({ key: z.string(), mime: z.string(), size: z.coerce.number() });

/** Potongan audio berurutan. Baris potongan hanya terlihat oleh yang boleh membaca rekamannya (Row Level Security). */
export async function listAudioFiles(databaseUrl: string, userId: string, recordingId: string): Promise<AudioFile[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select r2_key as key, mime_type as mime, size_bytes as size
                 from recording_chunks where recording_id = ${recordingId} order by seq`,
  );
  return z.array(audioRow).parse(rows);
}

export async function readAudioFile(databaseUrl: string, userId: string, recordingId: string, seq: number): Promise<AudioFile | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select r2_key as key, mime_type as mime, size_bytes as size
                 from recording_chunks where recording_id = ${recordingId} and seq = ${seq}`,
  );
  return z.array(audioRow).parse(rows)[0] ?? null;
}

/** Mencatat potongan yang sudah ada di R2. Potongan dengan nomor yang sama ditimpa, jadi aman diulang. */
export async function saveChunk(
  databaseUrl: string,
  userId: string,
  recordingId: string,
  chunk: { seq: number; r2Key: string; mimeType: string; sizeBytes: number; startMs: number; endMs: number | null },
): Promise<void> {
  const { seq, ...values } = chunk;
  await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(recordingChunks)
      .values({ recordingId, seq, ...values })
      .onConflictDoUpdate({
        target: [recordingChunks.recordingId, recordingChunks.seq],
        set: { ...values, transcribedAt: null },
      }),
  );
}

/** Memberi nama pembicara; `null` mengembalikan label bawaan. `false` bila pembicara tidak ada atau bukan pemiliknya. */
export async function renameSpeaker(
  databaseUrl: string,
  userId: string,
  recordingId: string,
  speaker: number,
  name: string | null,
): Promise<boolean> {
  const updated = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(recordingSpeakers)
      .set({ name })
      .where(and(eq(recordingSpeakers.recordingId, recordingId), eq(recordingSpeakers.speaker, speaker)))
      .returning({ speaker: recordingSpeakers.speaker }),
  );
  return updated.length > 0;
}
