import { env } from "cloudflare:workers";
import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { claimBrainSummary, loadBrainMembership, readBrainSummaryStatus, updateBrainSummary } from "@/lib/pipeline/brain-store";
import { withAiQuota } from "@/lib/quota/route";

/** Status summary brain, untuk dipantau halaman brain. */
export const GET = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Ringkasan tidak ditemukan.");
  const status = await readBrainSummaryStatus(db, user.id, id);
  return status ? jsonNoStore(status) : jsonError(404, "Ringkasan tidak ditemukan.");
});

/** Menyusun (atau menyusun ulang) summary gabungan brain dari summary rekaman-rekamannya. */
export const POST = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");

  const source = await loadBrainMembership(db, user.id, id);
  if (!source) return jsonError(404, "Brain tidak ditemukan.");
  if (source.recordingIds.length === 0) {
    return jsonError(409, "Belum ada rekaman yang selesai diproses di brain ini.");
  }

  return withAiQuota(db, user.id, () => startBrainSummary(db, user.id, id));
});

async function startBrainSummary(db: string, userId: string, id: string): Promise<Response> {
  if (!(await claimBrainSummary(db, userId, id))) return jsonError(409, "Ringkasan sedang disusun.");
  try {
    await env.BRAIN.create({ id: `${id}-brain-${Date.now()}`, params: { brainId: id, ownerId: userId } });
  } catch {
    // Tanpa ini status "processing" macet dan tombol terkunci sampai batas waktu.
    await updateBrainSummary(db, userId, id, { status: "failed", error: "Penyusunan tidak bisa dimulai. Coba lagi." });
    return jsonError(502, "Penyusunan tidak bisa dimulai. Coba lagi.");
  }
  return Response.json({ status: "processing" }, { status: 202 });
}
