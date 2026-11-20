import { and, eq, isNull } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { brainInvites } from "@/lib/db/schema";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; inviteId: string }> };

/** Mencabut tautan undangan. Anggota yang sudah bergabung lewat tautan ini tetap anggota. */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, inviteId } = await params;
  if (!isUuid(id) || !isUuid(inviteId)) return jsonError(404, "Undangan tidak ditemukan.");
  const revoked = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .update(brainInvites)
      .set({ revokedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(brainInvites.id, inviteId), eq(brainInvites.brainId, id), isNull(brainInvites.revokedAt)))
      .returning({ id: brainInvites.id }),
  );
  if (revoked.length === 0) return jsonError(404, "Undangan tidak ditemukan.");
  return new Response(null, { status: 204 });
}
