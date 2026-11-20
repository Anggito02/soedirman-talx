import { withUser } from "@/lib/db/client";
import { brainInvites } from "@/lib/db/schema";
import { hashInviteToken, INVITE_TTL_MS, newInviteToken } from "@/lib/brains/invites";
import { inviteRoleSchema } from "@/lib/brains/schemas";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/**
 * Membuat tautan undangan ke Collective Brain (hanya pemilik brain; dijaga Row Level Security). Token hanya dikirim
 * sekali di balasan ini; yang tersimpan hanya hash-nya.
 */
export async function POST(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = inviteRoleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Pilih peran: editor atau viewer.");
  const token = newInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  try {
    const [row] = await withUser(databaseUrl(), user.id, async (tx) =>
      tx
        .insert(brainInvites)
        .values({ brainId: id, tokenHash: await hashInviteToken(token), role: parsed.data.role, createdBy: user.id, expiresAt })
        .returning({ id: brainInvites.id }),
    );
    return Response.json({ id: row.id, path: `/undangan/${token}`, role: parsed.data.role, expiresAt: expiresAt.toISOString() }, { status: 201 });
  } catch {
    return jsonError(404, "Hanya pemilik Collective Brain yang bisa membuat undangan.");
  }
}
