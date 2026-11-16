import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { glossaryTerms } from "@/lib/db/schema";
import { updateTermSchema } from "@/lib/glossary/schemas";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; termId: string }> };

/** Mengubah istilah, ejaan lain, arti, atau bahasa. */
export async function PATCH(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, termId } = await params;
  if (!isUuid(id) || !isUuid(termId)) return jsonError(404, "Istilah tidak ditemukan.");
  const parsed = updateTermSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data istilah tidak valid.");
  const updated = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .update(glossaryTerms)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(glossaryTerms.id, termId), eq(glossaryTerms.brainId, id)))
      .returning({ id: glossaryTerms.id }),
  ).catch(() => null);
  if (updated === null) return jsonError(409, "Istilah ini sudah ada di kamus.");
  if (updated.length === 0) return jsonError(404, "Istilah tidak ditemukan.");
  return Response.json({ id: termId });
}

export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, termId } = await params;
  if (!isUuid(id) || !isUuid(termId)) return jsonError(404, "Istilah tidak ditemukan.");
  const deleted = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .delete(glossaryTerms)
      .where(and(eq(glossaryTerms.id, termId), eq(glossaryTerms.brainId, id)))
      .returning({ id: glossaryTerms.id }),
  );
  if (deleted.length === 0) return jsonError(404, "Istilah tidak ditemukan.");
  return new Response(null, { status: 204 });
}
