import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { savePrefs } from "@/lib/brains/store";
import { summaryPrefsSchema } from "@/lib/prefs/schemas";

/** Menyimpan preferensi summary. Hanya Main Brain yang menyimpannya; berlaku untuk summary yang disusun sesudahnya. */
export const PUT = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = await parseBody(request, summaryPrefsSchema);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Preferensi tidak valid.");
  if (!(await savePrefs(db, user.id, id, parsed.data))) return jsonError(404, "Main Brain tidak ditemukan.");
  return Response.json(parsed.data);
});
