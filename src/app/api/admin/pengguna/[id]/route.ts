import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError, jsonNoStore } from "@/lib/api/server";
import { adminFailure } from "@/lib/admin/respond";
import { setUserDisabled } from "@/lib/admin/store";

const bodySchema = z.object({ disabled: z.boolean() }).strict();

/** Menonaktifkan atau mengaktifkan akun pengguna (docs/PLAN.md bagian 41). */
export const PATCH = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  if (params.id.length === 0 || params.id.length > 200) return jsonError(404, "Data tidak ditemukan.");
  const parsed = await parseBody(request, bodySchema);
  if (!parsed.success) return jsonError(400, "Permintaan tidak valid.");
  return setUserDisabled(db, user.id, params.id, parsed.data.disabled).then(
    () => jsonNoStore({ disabled: parsed.data.disabled }),
    adminFailure,
  );
});
