import { env } from "cloudflare:workers";
import { KIND_MIME, MAX_CHUNK_BYTES, MAX_DURATION_MS, sniffAudioKind } from "./limits";
import { chunkKey } from "./server";
import { readOwnRecording, saveChunk } from "./store";

/** Pesan galat unggah potongan per kode; teksnya kunci kamus (`LABEL_CONSTANTS` di src/lib/i18n/keys.ts). */
export const CHUNK_MESSAGE = {
  invalid_position: "Posisi potongan tidak sah.",
  length_required: "Ukuran potongan tidak diketahui.",
  chunk_too_large: "Potongan terlalu besar.",
  not_found: "Rekaman tidak ditemukan.",
  already_finished: "Rekaman ini sudah selesai di-upload.",
  incomplete_body: "Potongan yang di-upload tidak lengkap.",
  unsupported_media: "Jenis file ini tidak didukung. Pakai MP3, M4A, WAV, OGG, WebM, FLAC, AMR, atau MP4.",
} as const;
export type ChunkCode = keyof typeof CHUNK_MESSAGE;

export type ChunkFailure = { ok: false; status: number; code: ChunkCode; message: string };
export type ChunkResult = { ok: true } | ChunkFailure;

const fail = (status: number, code: ChunkCode): ChunkFailure => ({ ok: false, status, code, message: CHUNK_MESSAGE[code] });

/**
 * Menerima satu potongan audio, untuk perekam web dan API v1 (docs/PLAN.md bagian 41.3). Aman diulang: potongan dengan
 * nomor yang sama ditimpa. Ukuran diperiksa sebelum isi dibaca, dan jenis file dikenali dari isinya, bukan dari nama
 * atau header. `clientId` diisi untuk API v1: rekaman harus dibuat oleh aplikasi itu.
 */
export async function acceptChunk(input: {
  databaseUrl: string;
  userId: string;
  recordingId: string;
  seq: number;
  request: Request;
  clientId?: string;
}): Promise<ChunkResult> {
  const { databaseUrl, userId, recordingId, seq, request } = input;
  const url = new URL(request.url);
  const startMs = Number(url.searchParams.get("startMs") ?? "0");
  const endParam = url.searchParams.get("endMs");
  const endMs = endParam === null ? null : Number(endParam);
  if (!Number.isInteger(startMs) || startMs < 0 || startMs > MAX_DURATION_MS) return fail(400, "invalid_position");
  if (endMs !== null && (!Number.isInteger(endMs) || endMs < startMs || endMs > MAX_DURATION_MS)) {
    return fail(400, "invalid_position");
  }

  const declared = Number(request.headers.get("content-length") ?? "NaN");
  if (!Number.isFinite(declared) || declared <= 0) return fail(411, "length_required");
  if (declared > MAX_CHUNK_BYTES) return fail(413, "chunk_too_large");

  // Hanya pemilik: anggota Collective Brain bisa membaca rekaman, tetapi tidak boleh menitipkan audio ke R2.
  const rec = await readOwnRecording(databaseUrl, userId, recordingId);
  if (!rec || (input.clientId !== undefined && rec.client_id !== input.clientId)) return fail(404, "not_found");
  if (rec.status !== "uploading") return fail(409, "already_finished");

  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength !== declared) return fail(400, "incomplete_body");
  // Pada tata letak satu aliran, potongan setelah yang pertama adalah lanjutan berkas tanpa kepala, jadi jenisnya tidak
  // bisa dikenali; jenis berkas diambil dari potongan pertama.
  const continuation = rec.layout === "stream" && seq > 0;
  const kind = continuation ? null : sniffAudioKind(body.subarray(0, 16));
  if (!continuation && !kind) {
    return fail(415, "unsupported_media");
  }
  const mimeType = kind ? KIND_MIME[kind] : "application/octet-stream";

  const key = chunkKey(userId, recordingId, seq);
  await env.AUDIO.put(key, body, { httpMetadata: { contentType: mimeType } });
  await saveChunk(databaseUrl, userId, recordingId, { seq, r2Key: key, mimeType, sizeBytes: body.byteLength, startMs, endMs });
  return { ok: true };
}
