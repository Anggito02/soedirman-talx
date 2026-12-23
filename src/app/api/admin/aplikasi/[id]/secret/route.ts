import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { adminFailure } from "@/lib/admin/respond";
import { rotateClientSecret } from "@/lib/admin/store";

/** Membuat secret baru untuk aplikasi; secret lama langsung tidak berlaku (docs/PLAN.md bagian 41). */
export const POST = userRoute<{ id: string }>(async ({ params, user, db }) => {
  if (!isUuid(params.id)) return jsonError(404, "Data tidak ditemukan.");
  return rotateClientSecret(db, user.id, params.id).then((secret) => jsonNoStore({ secret }), adminFailure);
});
