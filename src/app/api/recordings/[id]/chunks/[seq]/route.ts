import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { acceptChunk } from "@/lib/recordings/chunk-upload";

/**
 * Mengunggah satu potongan audio. Aman diulang: potongan dengan nomor yang sama ditimpa, sehingga
 * browser bisa mengirim ulang potongan yang gagal tanpa membuat duplikat. Pemeriksaannya di `acceptChunk`.
 */
export const PUT = userRoute<{ id: string; seq: string }>(async ({ request, params, user, db }) => {
  const { id, seq: seqText } = params;
  const seq = Number(seqText);
  if (!isUuid(id) || !Number.isInteger(seq) || seq < 0 || seq > 500) return jsonError(404, "Potongan tidak dikenal.");
  const result = await acceptChunk({ databaseUrl: db, userId: user.id, recordingId: id, seq, request });
  return result.ok ? new Response(null, { status: 204 }) : jsonError(result.status, result.message);
});
