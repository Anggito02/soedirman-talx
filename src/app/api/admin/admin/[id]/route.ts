import { userRoute } from "@/lib/api/route";
import { jsonError } from "@/lib/api/server";
import { adminFailure } from "@/lib/admin/respond";
import { revokeAdmin } from "@/lib/admin/store";

/** Mencabut peran admin, khusus superadmin (docs/PLAN.md bagian 41). */
export const DELETE = userRoute<{ id: string }>(async ({ params, user, db }) => {
  if (params.id.length === 0 || params.id.length > 200) return jsonError(404, "Data tidak ditemukan.");
  return revokeAdmin(db, user.id, params.id).then(() => new Response(null, { status: 204 }), adminFailure);
});
