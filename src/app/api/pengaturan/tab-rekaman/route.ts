import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError } from "@/lib/api/server";
import { getAccount } from "@/lib/account/bootstrap";
import { tabPrefsInput } from "@/lib/prefs/tabs";
import { saveRecordingTabs } from "@/lib/prefs/tabs-store";

/** Menyalakan atau mematikan tab halaman rekaman (docs/PLAN.md bagian 40). Disimpan di akun. */
export const POST = userRoute(async ({ request, user, db }) => {
  const parsed = await parseBody(request, tabPrefsInput);
  if (!parsed.success) return jsonError(400, "Pengaturan tidak dikenal.");
  await getAccount(db, user);
  return Response.json({ tabs: await saveRecordingTabs(db, user.id, parsed.data) });
});
