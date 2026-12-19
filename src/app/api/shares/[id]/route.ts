import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { shareTokenKey } from "@/lib/share/key";
import { getShareLinkToken, revokeShareLink } from "@/lib/share/store";

/**
 * Token link aktif untuk disalin lagi (docs/PLAN.md bagian 31): bagi pembuatnya, pemilik rekaman, atau pemilik brain.
 * Token tidak dicatat di log dan tidak disimpan cache.
 */
export const GET = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Link tidak ditemukan.");
  const found = await getShareLinkToken(db, user.id, id, await shareTokenKey());
  if (!found) return jsonError(404, "Link ini tidak bisa disalin lagi.");
  return jsonNoStore({ token: found.token });
});

/** Mencabut link berbagi: oleh pembuatnya, pemilik rekaman, atau pemilik brain (docs/PLAN.md bagian 27). */
export const DELETE = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Link tidak ditemukan.");
  const revoked = await revokeShareLink(db, user.id, id);
  if (!revoked) return jsonError(404, "Link tidak ditemukan atau sudah dicabut.");
  return new Response(null, { status: 204 });
});
