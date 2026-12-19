import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { feedbackSchema } from "@/lib/feedback/schemas";
import { deleteFeedback, saveFeedback } from "@/lib/feedback/store";

/** Menyimpan (atau mengganti) penilaian pengguna atas summary gabungan sebuah brain. */
export const PUT = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = await parseBody(request, feedbackSchema);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Penilaian tidak valid.");
  // Ditolak Row Level Security dianggap sama dengan summary yang tidak ada.
  const saved = await saveFeedback(db, user.id, { brainId: id }, parsed.data).catch(() => false);
  return saved ? Response.json({ ok: true }) : jsonError(404, "Summary brain ini belum selesai disusun.");
});

/** Menghapus penilaian. */
export const DELETE = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  await deleteFeedback(db, user.id, { brainId: id });
  return new Response(null, { status: 204 });
});
