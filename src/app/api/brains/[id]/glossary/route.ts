import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { listGlossary } from "@/lib/glossary/queries";
import { createTermSchema } from "@/lib/glossary/schemas";
import { addTerm } from "@/lib/glossary/store";

/** Daftar istilah sebuah brain. */
export const GET = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  return jsonNoStore(await listGlossary(db, user.id, id));
});

/** Menambah istilah. Brain milik orang lain ditolak oleh Row Level Security. */
export const POST = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = await parseBody(request, createTermSchema);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data istilah tidak valid.");
  let termId: string | null;
  try {
    termId = await addTerm(db, user.id, id, parsed.data);
  } catch {
    return jsonError(404, "Brain tidak ditemukan.");
  }
  if (termId === null) return jsonError(409, "Istilah ini sudah ada di kamus.");
  return Response.json({ id: termId }, { status: 201 });
});
