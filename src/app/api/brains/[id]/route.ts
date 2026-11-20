import { and, eq, ne } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { brains } from "@/lib/db/schema";
import { updateBrainSchema } from "@/lib/brains/schemas";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Mengubah nama, topik, atau deskripsi brain. Main Brain boleh diganti namanya. */
export async function PATCH(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = updateBrainSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Data brain tidak valid.");
  const updated = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .update(brains)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(brains.id, id))
      .returning({ id: brains.id }),
  );
  if (updated.length === 0) return jsonError(404, "Brain tidak ditemukan.");
  return Response.json({ id });
}

/**
 * Menghapus Private Brain atau Collective Brain (pemiliknya). Rekamannya tetap ada; hanya keanggotaan, anggota,
 * undangan, dan semua hasil brain itu yang ikut terhapus.
 */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const deleted = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .delete(brains)
      .where(and(eq(brains.id, id), ne(brains.type, "main")))
      .returning({ id: brains.id }),
  );
  if (deleted.length === 0) return jsonError(404, "Brain tidak ditemukan, atau Main Brain yang tidak bisa dihapus.");
  return new Response(null, { status: 204 });
}
