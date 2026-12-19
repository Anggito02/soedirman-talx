import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { revokeInvite } from "@/lib/brains/store";

/** Mencabut tautan undangan. Anggota yang sudah bergabung lewat tautan ini tetap anggota. */
export const DELETE = userRoute<{ id: string; inviteId: string }>(async ({ params, user, db }) => {
  const { id, inviteId } = params;
  if (!isUuid(id) || !isUuid(inviteId)) return jsonError(404, "Undangan tidak ditemukan.");
  if (!(await revokeInvite(db, user.id, id, inviteId))) return jsonError(404, "Undangan tidak ditemukan.");
  return new Response(null, { status: 204 });
});
