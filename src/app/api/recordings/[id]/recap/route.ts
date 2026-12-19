import { env } from "cloudflare:workers";
import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { markRecapProcessing, readRecapStatus, recapReadiness } from "@/lib/pipeline/recap-store";
import { withAiQuota } from "@/lib/quota/route";

/** Status rekap suara, untuk dipantau halaman rekaman. */
export const GET = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekap tidak ditemukan.");
  const recap = await readRecapStatus(db, user.id, id);
  return recap ? jsonNoStore(recap) : jsonError(404, "Rekap tidak ditemukan.");
});

/** Membuat (atau membuat ulang) rekap suara dari summary terbaru (docs/PLAN.md bagian 20). */
export const POST = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  if (!env.GEMINI_API_KEY) return jsonError(503, "Layanan suara belum disiapkan.");

  const readiness = await recapReadiness(db, user.id, id);
  if (readiness === "not-found") return jsonError(404, "Rekaman tidak ditemukan.");
  if (readiness === "no-summary") return jsonError(409, "Rekap bisa dibuat setelah ringkasan selesai.");
  if (readiness === "busy") return jsonError(409, "Rekap sedang dibuat.");

  return withAiQuota(db, user.id, async () => {
    await markRecapProcessing(db, user.id, id);
    await env.RECAP.create({ id: `${id}-rekap-${Date.now()}`, params: { recordingId: id, ownerId: user.id } });
    return Response.json({ status: "processing" }, { status: 202 });
  });
});
