import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError, jsonNoStore } from "@/lib/api/server";
import { adminFailure } from "@/lib/admin/respond";
import { grantInput } from "@/lib/admin/roles";
import { grantAdmin } from "@/lib/admin/store";

/** Mengangkat admin atau mengubah izinnya, khusus superadmin (docs/PLAN.md bagian 41). */
export const POST = userRoute(async ({ request, user, db }) => {
  const parsed = await parseBody(request, grantInput);
  if (!parsed.success) return jsonError(400, "Isi email dan pilih minimal satu bidang.");
  return grantAdmin(db, user.id, parsed.data.email, parsed.data.permissions).then(() => jsonNoStore({ ok: true }), adminFailure);
});
