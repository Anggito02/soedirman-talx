import { isUuid } from "@/lib/api/server";
import { json, problem, v1Route } from "@/lib/api-v1/http";
import { isClientRecording } from "@/lib/api-v1/recordings";
import { finishRecordingBody } from "@/lib/api-v1/schemas";
import { startPipeline } from "@/lib/recordings/server";
import { finishUpload } from "@/lib/recordings/store";

/** Menutup unggahan dan memulai pemrosesan (docs/PLAN.md bagian 41.3). Hanya berlaku sekali per rekaman. */
export const POST = v1Route<{ id: string }>("recordings:write", async ({ request, params, grant, db }) => {
  if (!isUuid(params.id) || !(await isClientRecording(db, grant.userId, grant.clientId, params.id))) {
    return problem(404, "not_found", "Rekaman tidak ditemukan.");
  }
  const parsed = finishRecordingBody.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return problem(400, "invalid_request", "Durasi rekaman tidak sah.");
  const outcome = await finishUpload(db, grant.userId, params.id, parsed.data.durationMs ?? null);
  if (outcome === "empty") return problem(409, "conflict", "Belum ada audio yang di-upload.");
  if (outcome === "too-large") return problem(413, "payload_too_large", "Total audio rekaman ini terlalu besar.");
  if (outcome === "not-uploading") return problem(409, "conflict", "Rekaman ini sudah diproses.");
  await startPipeline(params.id, grant.userId);
  return json({ id: params.id, status: "queued" }, 202, { location: `/api/v1/recordings/${params.id}` });
});
