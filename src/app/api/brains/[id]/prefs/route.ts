import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { brains } from "@/lib/db/schema";
import { summaryPrefsSchema } from "@/lib/prefs/schemas";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Menyimpan preferensi summary. Hanya Main Brain yang menyimpannya; berlaku untuk summary yang disusun sesudahnya. */
export async function PUT(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = summaryPrefsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Preferensi tidak valid.");
  const updated = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .update(brains)
      .set({ summaryPrefs: parsed.data, updatedAt: new Date() })
      .where(and(eq(brains.id, id), eq(brains.type, "main")))
      .returning({ id: brains.id }),
  );
  if (updated.length === 0) return jsonError(404, "Main Brain tidak ditemukan.");
  return Response.json(parsed.data);
}
