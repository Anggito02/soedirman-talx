import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError, jsonNoStore } from "@/lib/api/server";
import { adminFailure } from "@/lib/admin/respond";
import { clientInput } from "@/lib/admin/roles";
import { createClient } from "@/lib/admin/store";

/** Mendaftarkan aplikasi Open API baru (docs/PLAN.md bagian 41). Secret dikembalikan sekali saja. */
export const POST = userRoute(async ({ request, user, db }) => {
  const parsed = await parseBody(request, clientInput);
  if (!parsed.success) return jsonError(400, "Isian aplikasi belum lengkap atau tidak valid.");
  return createClient(db, user.id, parsed.data).then((created) => jsonNoStore(created, 201), adminFailure);
});
