import { isUuid } from "@/lib/api/server";
import { problem, v1Route } from "@/lib/api-v1/http";
import { acceptChunk } from "@/lib/recordings/chunk-upload";

/**
 * Mengunggah satu potongan audio (docs/PLAN.md bagian 41.3), dengan pemeriksaan yang sama seperti perekam web:
 * ukuran sebelum isi dibaca, jenis file dari isinya, dan aman diulang. `?startMs=` dan `?endMs=` di alamat.
 */
export const PUT = v1Route<{ id: string; seq: string }>("recordings:write", async ({ request, params, grant, db }) => {
  const seq = Number(params.seq);
  if (!isUuid(params.id) || !Number.isInteger(seq) || seq < 0 || seq > 500) return problem(404, "not_found", "Potongan tidak dikenal.");
  const result = await acceptChunk({ databaseUrl: db, userId: grant.userId, recordingId: params.id, seq, request, clientId: grant.clientId });
  return result.ok ? new Response(null, { status: 204 }) : problem(result.status, result.code, result.message);
});
