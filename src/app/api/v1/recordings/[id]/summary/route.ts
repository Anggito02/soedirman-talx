import { isUuid } from "@/lib/api/server";
import { json, problem, v1Route } from "@/lib/api-v1/http";
import { isClientRecording } from "@/lib/api-v1/recordings";
import { startPipeline } from "@/lib/recordings/server";
import { requestSummary, undoQueued } from "@/lib/recordings/summary-request";

/**
 * Meminta penyusunan summary untuk rekaman buatan aplikasi ini yang berstatus "Transkrip siap"
 * (docs/PLAN.md bagian 29 & 41.3).
 */
export const POST = v1Route<{ id: string }>("recordings:write", async ({ params, grant, db }) => {
  if (!isUuid(params.id) || !(await isClientRecording(db, grant.userId, grant.clientId, params.id))) {
    return problem(404, "not_found", "Rekaman tidak ditemukan.");
  }
  if (!(await requestSummary(db, grant.userId, params.id))) {
    return problem(409, "conflict", "Summary rekaman ini sudah diminta atau transkripnya belum siap.");
  }
  try {
    await startPipeline(params.id, grant.userId);
  } catch (cause) {
    console.error("rantai summary v1 gagal dimulai", { recordingId: params.id, error: cause instanceof Error ? cause.name : "unknown" });
    await undoQueued(db, grant.userId, params.id, "transcribed");
    return problem(503, "service_unavailable", "Pemrosesan belum bisa dimulai. Coba lagi sebentar lagi.");
  }
  return json({ id: params.id, status: "queued" }, 202, { location: `/api/v1/recordings/${params.id}` });
});
