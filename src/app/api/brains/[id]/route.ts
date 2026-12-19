import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { updateBrainSchema } from "@/lib/brains/schemas";
import { deleteBrain, updateBrain } from "@/lib/brains/store";

/** Mengubah nama, topik, atau deskripsi brain. Main Brain boleh diganti namanya. */
export const PATCH = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = await parseBody(request, updateBrainSchema);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data brain tidak valid.");
  if (!(await updateBrain(db, user.id, id, parsed.data))) return jsonError(404, "Brain tidak ditemukan.");
  return Response.json({ id });
});

/**
 * Menghapus Private Brain atau Collective Brain (pemiliknya). Rekamannya tetap ada; hanya keanggotaan, anggota,
 * undangan, dan semua hasil brain itu yang ikut terhapus.
 */
export const DELETE = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  if (!(await deleteBrain(db, user.id, id))) {
    return jsonError(404, "Brain tidak ditemukan, atau Main Brain yang tidak bisa dihapus.");
  }
  return new Response(null, { status: 204 });
});
