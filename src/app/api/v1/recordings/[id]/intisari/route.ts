import { isUuid } from "@/lib/api/server";
import { json, problem, v1Route } from "@/lib/api-v1/http";
import { isClientRecording, readIntisari } from "@/lib/api-v1/recordings";

/**
 * Intisari rekaman (docs/PLAN.md bagian 41.3): data rekaman, Inti, poin kunci dengan cap waktu, dan mind map sebagai
 * pohon JSON. `?brain=` memilih versi Team Brain (Collective Brain yang memuat rekaman ini).
 */
export const GET = v1Route<{ id: string }>("recordings:read", async ({ request, params, grant, db }) => {
  if (!isUuid(params.id) || !(await isClientRecording(db, grant.userId, grant.clientId, params.id))) {
    return problem(404, "not_found", "Rekaman tidak ditemukan.");
  }
  const brain = new URL(request.url).searchParams.get("brain");
  if (brain !== null && !isUuid(brain)) return problem(400, "invalid_request", "brain harus id Team Brain.");
  const result = await readIntisari(db, grant.userId, params.id, brain);
  if (result.ok) return json(result.intisari);
  if (result.reason === "summary_unavailable") {
    return problem(409, "summary_unavailable", "Summary rekaman ini belum tersedia. Pantau statusnya lalu coba lagi.", { "retry-after": "30" });
  }
  return problem(404, "not_found", "Rekaman atau Team Brain tidak ditemukan.");
});
