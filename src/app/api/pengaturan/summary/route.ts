import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError } from "@/lib/api/server";
import { getAccount } from "@/lib/account/bootstrap";
import { saveAutoSummary } from "@/lib/recordings/summary-request";

const bodySchema = z.object({ autoSummary: z.boolean() });

/** Pengaturan "Buat summary otomatis" (docs/PLAN.md bagian 29). Berlaku untuk rekaman yang dibuat sesudahnya. */
export const POST = userRoute(async ({ request, user, db }) => {
  const parsed = await parseBody(request, bodySchema);
  if (!parsed.success) return jsonError(400, "Pengaturan tidak dikenal.");
  await getAccount(db, user);
  return Response.json({ autoSummary: await saveAutoSummary(db, user.id, parsed.data.autoSummary) });
});
