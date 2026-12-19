import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { correctSegmentSchema } from "@/lib/glossary/schemas";
import { correctSegment } from "@/lib/glossary/store";

/**
 * Mengoreksi teks satu bagian transkrip; kata yang diganti dipakai sebagai petunjuk transkripsi berikutnya
 * (docs/PLAN.md bagian 10).
 */
export const PATCH = userRoute<{ id: string; seq: string }>(async ({ request, params, user, db }) => {
  const { id, seq: seqText } = params;
  const seq = Number(seqText);
  if (!isUuid(id) || !Number.isInteger(seq) || seq < 0) return jsonError(404, "Bagian transkrip tidak ditemukan.");
  const parsed = await parseBody(request, correctSegmentSchema);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Teks tidak valid.");
  const result = await correctSegment(db, user.id, id, seq, parsed.data.text);
  if (!result) return jsonError(404, "Bagian transkrip tidak ditemukan.");
  return Response.json(result);
});
