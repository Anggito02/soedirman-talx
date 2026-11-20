import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { brainMembers } from "@/lib/db/schema";
import { memberRoleSchema } from "@/lib/brains/schemas";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; userId: string }> };

/** Id pengguna berasal dari layanan login; dibatasi bentuknya supaya tidak dipakai untuk hal lain. */
const validUserId = (value: string) => value.length > 0 && value.length <= 128 && /^[A-Za-z0-9_-]+$/.test(value);

/** Mengubah peran anggota Collective Brain (hanya pemilik brain; dijaga Row Level Security). */
export async function PATCH(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, userId } = await params;
  if (!isUuid(id) || !validUserId(userId)) return jsonError(404, "Anggota tidak ditemukan.");
  const parsed = memberRoleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Peran tidak dikenal.");
  const updated = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .update(brainMembers)
      .set({ role: parsed.data.role, updatedAt: new Date() })
      .where(and(eq(brainMembers.brainId, id), eq(brainMembers.userId, userId)))
      .returning({ userId: brainMembers.userId }),
  );
  if (updated.length === 0) return jsonError(404, "Anggota tidak ditemukan, atau hanya pemilik brain yang bisa mengubah peran.");
  return Response.json({ role: parsed.data.role });
}

/** Mengeluarkan anggota (pemilik brain), atau keluar sendiri dari brain (anggota itu sendiri). */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, userId } = await params;
  if (!isUuid(id) || !validUserId(userId)) return jsonError(404, "Anggota tidak ditemukan.");
  const removed = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .delete(brainMembers)
      .where(and(eq(brainMembers.brainId, id), eq(brainMembers.userId, userId)))
      .returning({ userId: brainMembers.userId }),
  );
  if (removed.length === 0) return jsonError(404, "Anggota tidak ditemukan.");
  return new Response(null, { status: 204 });
}
