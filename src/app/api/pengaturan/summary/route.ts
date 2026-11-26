import { z } from "zod";
import { getAccount } from "@/lib/account/bootstrap";
import { saveAutoSummary } from "@/lib/recordings/summary-request";
import { databaseUrl, jsonError, requireUser } from "@/lib/recordings/server";

const bodySchema = z.object({ autoSummary: z.boolean() });

/** Pengaturan "Buat summary otomatis" (docs/PLAN.md bagian 29). Berlaku untuk rekaman yang dibuat sesudahnya. */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Pengaturan tidak dikenal.");
  const db = databaseUrl();
  await getAccount(db, user);
  return Response.json({ autoSummary: await saveAutoSummary(db, user.id, parsed.data.autoSummary) });
}
