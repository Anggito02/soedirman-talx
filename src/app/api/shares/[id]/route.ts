import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";
import { revokeShareLink } from "@/lib/share/store";

type Context = { params: Promise<{ id: string }> };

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
