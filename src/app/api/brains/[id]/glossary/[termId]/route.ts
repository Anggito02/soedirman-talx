import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { updateTermSchema } from "@/lib/glossary/schemas";
import { deleteTerm, updateTerm } from "@/lib/glossary/store";

/** Mengubah istilah, ejaan lain, arti, atau bahasa. */
export const PATCH = userRoute<{ id: string; termId: string }>(async ({ request, params, user, db }) => {
  const { id, termId } = params;
  if (!isUuid(id) || !isUuid(termId)) return jsonError(404, "Istilah tidak ditemukan.");
  const parsed = await parseBody(request, updateTermSchema);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data istilah tidak valid.");
  let updated: boolean;
  try {
    updated = await updateTerm(db, user.id, id, termId, parsed.data);
  } catch {
    return jsonError(409, "Istilah ini sudah ada di kamus.");
  }
  if (!updated) return jsonError(404, "Istilah tidak ditemukan.");
  return Response.json({ id: termId });
});

export const DELETE = userRoute<{ id: string; termId: string }>(async ({ params, user, db }) => {
  const { id, termId } = params;
  if (!isUuid(id) || !isUuid(termId)) return jsonError(404, "Istilah tidak ditemukan.");
  if (!(await deleteTerm(db, user.id, id, termId))) return jsonError(404, "Istilah tidak ditemukan.");
  return new Response(null, { status: 204 });
});
