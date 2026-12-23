import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { adminFailure } from "@/lib/admin/respond";
import { clientInput } from "@/lib/admin/roles";
import { setClientStatus, updateClient } from "@/lib/admin/store";

const bodySchema = z.union([z.object({ active: z.boolean() }).strict(), clientInput]);

/** Mengubah aplikasi, atau menyalakan dan menonaktifkannya (docs/PLAN.md bagian 41). */
export const PATCH = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  if (!isUuid(params.id)) return jsonError(404, "Data tidak ditemukan.");
  const parsed = await parseBody(request, bodySchema);
  if (!parsed.success) return jsonError(400, "Isian aplikasi belum lengkap atau tidak valid.");
  const body = parsed.data;
  const action = "active" in body ? setClientStatus(db, user.id, params.id, body.active) : updateClient(db, user.id, params.id, body);
  return action.then((client) => jsonNoStore({ client }), adminFailure);
});
