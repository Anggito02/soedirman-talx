import { env } from "cloudflare:workers";
import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { chunkKey } from "@/lib/recordings/server";
import { readOwnRecording, saveChunk } from "@/lib/recordings/store";
import { KIND_MIME, MAX_CHUNK_BYTES, MAX_DURATION_MS, sniffAudioKind } from "@/lib/recordings/limits";

/**
 * Mengunggah satu potongan audio. Aman diulang: potongan dengan nomor yang sama ditimpa, sehingga
 * browser bisa mengirim ulang potongan yang gagal tanpa membuat duplikat.
 */
export const PUT = userRoute<{ id: string; seq: string }>(async ({ request, params, user, db }) => {
  const { id, seq: seqText } = params;
  const seq = Number(seqText);
  if (!isUuid(id) || !Number.isInteger(seq) || seq < 0 || seq > 500) return jsonError(404, "Potongan tidak dikenal.");

  const url = new URL(request.url);
  const startMs = Number(url.searchParams.get("startMs") ?? "0");
  const endParam = url.searchParams.get("endMs");
  const endMs = endParam === null ? null : Number(endParam);
  if (!Number.isInteger(startMs) || startMs < 0 || startMs > MAX_DURATION_MS) {
    return jsonError(400, "Posisi potongan tidak sah.");
  }
  if (endMs !== null && (!Number.isInteger(endMs) || endMs < startMs || endMs > MAX_DURATION_MS)) {
    return jsonError(400, "Posisi potongan tidak sah.");
  }

  // Ukuran diperiksa sebelum isi dibaca.
  const declared = Number(request.headers.get("content-length") ?? "NaN");
  if (!Number.isFinite(declared) || declared <= 0) return jsonError(411, "Ukuran potongan tidak diketahui.");
  if (declared > MAX_CHUNK_BYTES) return jsonError(413, "Potongan terlalu besar.");

  // Hanya pemilik: anggota Collective Brain bisa membaca rekaman, tetapi tidak boleh menitipkan audio ke R2.
  const rec = await readOwnRecording(db, user.id, id);
  if (!rec) return jsonError(404, "Rekaman tidak ditemukan.");
  if (rec.status !== "uploading") return jsonError(409, "Rekaman ini sudah selesai di-upload.");

  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength !== declared) return jsonError(400, "Potongan yang di-upload tidak lengkap.");
  // Pada tata letak satu aliran, potongan setelah yang pertama adalah lanjutan berkas tanpa kepala,
  // jadi jenisnya tidak bisa dikenali; jenis berkas diambil dari potongan pertama.
  const continuation = rec.layout === "stream" && seq > 0;
  const kind = continuation ? null : sniffAudioKind(body.subarray(0, 16));
  if (!continuation && !kind) {
    return jsonError(415, "Jenis file ini tidak didukung. Pakai MP3, M4A, WAV, OGG, WebM, FLAC, AMR, atau MP4.");
  }
  const mimeType = kind ? KIND_MIME[kind] : "application/octet-stream";

  const key = chunkKey(user.id, id, seq);
  await env.AUDIO.put(key, body, { httpMetadata: { contentType: mimeType } });
  await saveChunk(db, user.id, id, { seq, r2Key: key, mimeType, sizeBytes: body.byteLength, startMs, endMs });
  return new Response(null, { status: 204 });
});
