import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { revokeConnectedApp } from "@/lib/oauth/store";

/** Mencabut izin sebuah aplikasi terhubung beserta semua tokennya (docs/PLAN.md bagian 41.2). */
export const DELETE = userRoute<{ clientId: string }>(async ({ params, user, db }) => {
  if (!isUuid(params.clientId)) return jsonError(404, "Aplikasi tidak ditemukan.");
  const found = await revokeConnectedApp(db, user.id, params.clientId);
  return found ? new Response(null, { status: 204 }) : jsonError(404, "Aplikasi tidak ditemukan.");
});
