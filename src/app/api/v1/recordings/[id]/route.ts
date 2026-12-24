import { isUuid } from "@/lib/api/server";
import { json, problem, v1Route } from "@/lib/api-v1/http";
import { isClientRecording, readClientStatus } from "@/lib/api-v1/recordings";

const WORKING = new Set(["queued", "transcribing", "summarizing"]);

/** Status dan kemajuan rekaman (docs/PLAN.md bagian 41.3). Selama diproses, `Retry-After` menyarankan jeda polling. */
export const GET = v1Route<{ id: string }>("recordings:read", async ({ params, grant, db }) => {
  if (!isUuid(params.id) || !(await isClientRecording(db, grant.userId, grant.clientId, params.id))) {
    return problem(404, "not_found", "Rekaman tidak ditemukan.");
  }
  const status = await readClientStatus(db, grant.userId, params.id);
  if (!status) return problem(404, "not_found", "Rekaman tidak ditemukan.");
  return json(status, 200, WORKING.has(status.status) && !status.stale ? { "retry-after": "15" } : {});
});
