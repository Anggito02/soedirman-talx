import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { withAiQuota } from "@/lib/quota/route";
import { startPipeline } from "@/lib/recordings/server";
import { requeueRecording } from "@/lib/recordings/store";

/**
 * Mengulang pemrosesan rekaman yang gagal atau macet. Alur berantai melewati tahap yang sudah tersimpan, jadi pekerjaan
 * tidak diulang dari nol (docs/PLAN.md bagian 26).
 */
export const POST = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  return withAiQuota(db, user.id, async () => {
    const requeued = await requeueRecording(db, user.id, id);
    if (!requeued) return jsonError(409, "Hanya rekaman yang gagal atau macet yang bisa diproses ulang.");
    // Susun ulang summary yang gagal di tengah dilanjutkan sebagai susun ulang (docs/PLAN.md bagian 38).
    await startPipeline(id, user.id, { resummarize: requeued.resummaryPending });
    return Response.json({ status: "queued" }, { status: 202 });
  });
});
