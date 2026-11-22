import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { recordingChunks, recordings } from "@/lib/db/schema";
import { KIND_MIME, MAX_CHUNK_BYTES, MAX_DURATION_MS, sniffAudioKind } from "@/lib/recordings/limits";
import { chunkKey, databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; seq: string }> };

/**
 * Mengunggah satu potongan audio. Aman diulang: potongan dengan nomor yang sama ditimpa, sehingga
 * browser bisa mengirim ulang potongan yang gagal tanpa membuat duplikat.
 */
export async function PUT(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, seq: seqText } = await params;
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

  const db = databaseUrl();
  const [rec] = await withUser(db, user.id, (tx) =>
    // Hanya pemilik: anggota Collective Brain bisa membaca rekaman, tetapi tidak boleh menitipkan audio ke R2.
    tx
      .select({ status: recordings.status, layout: recordings.layout })
      .from(recordings)
      .where(and(eq(recordings.id, id), eq(recordings.ownerId, user.id))),
  );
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
  await withUser(db, user.id, (tx) =>
    tx
      .insert(recordingChunks)
      .values({ recordingId: id, seq, r2Key: key, mimeType, sizeBytes: body.byteLength, startMs, endMs })
      .onConflictDoUpdate({
        target: [recordingChunks.recordingId, recordingChunks.seq],
        set: { r2Key: key, mimeType, sizeBytes: body.byteLength, startMs, endMs, transcribedAt: null },
      }),
  );
  return new Response(null, { status: 204 });
}
