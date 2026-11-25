import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";
import { shareTokenKey } from "@/lib/share/key";
import { getShareLinkToken, revokeShareLink } from "@/lib/share/store";

type Context = { params: Promise<{ id: string }> };

/**
 * Token link aktif untuk disalin lagi (docs/PLAN.md bagian 31): bagi pembuatnya, pemilik rekaman, atau pemilik brain.
 * Token tidak dicatat di log dan tidak disimpan cache.
 */
export async function GET(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Link tidak ditemukan.");
  const found = await getShareLinkToken(databaseUrl(), user.id, id, await shareTokenKey());
  if (!found) return jsonError(404, "Link ini tidak bisa disalin lagi.");
  return Response.json({ token: found.token }, { headers: { "cache-control": "no-store" } });
}

/** Mencabut link berbagi: oleh pembuatnya, pemilik rekaman, atau pemilik brain (docs/PLAN.md bagian 27). */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Link tidak ditemukan.");
  const revoked = await revokeShareLink(databaseUrl(), user.id, id);
  if (!revoked) return jsonError(404, "Link tidak ditemukan atau sudah dicabut.");
  return new Response(null, { status: 204 });
}
