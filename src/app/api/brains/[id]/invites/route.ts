import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { hashInviteToken, INVITE_TTL_MS, newInviteToken } from "@/lib/brains/invites";
import { inviteRoleSchema } from "@/lib/brains/schemas";
import { insertInvite } from "@/lib/brains/store";

/**
 * Membuat tautan undangan ke Collective Brain (hanya pemilik brain; dijaga Row Level Security). Token hanya dikirim
 * sekali di balasan ini; yang tersimpan hanya hash-nya.
 */
export const POST = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = await parseBody(request, inviteRoleSchema);
  if (!parsed.success) return jsonError(400, "Pilih peran: editor atau viewer.");
  const token = newInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  try {
    const inviteId = await insertInvite(db, user.id, {
      brainId: id,
      tokenHash: await hashInviteToken(token),
      role: parsed.data.role,
      expiresAt,
    });
    return Response.json({ id: inviteId, path: `/undangan/${token}`, role: parsed.data.role, expiresAt: expiresAt.toISOString() }, { status: 201 });
  } catch {
    return jsonError(404, "Hanya pemilik Collective Brain yang bisa membuat undangan.");
  }
});
