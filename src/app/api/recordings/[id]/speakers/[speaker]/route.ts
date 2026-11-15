import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withUser } from "@/lib/db/client";
import { recordingSpeakers } from "@/lib/db/schema";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; speaker: string }> };

const bodySchema = z.object({
  // Kosong berarti kembali ke label bawaan "Pembicara N".
  name: z
    .string()
    .trim()
    .max(60)
    .transform((v) => v || null),
});

/** Memberi nama pada satu pembicara (docs/PLAN.md bagian 19). */
export async function PATCH(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, speaker: speakerText } = await params;
  const speaker = Number(speakerText);
  if (!isUuid(id) || !Number.isInteger(speaker) || speaker < 0 || speaker > 1000) {
    return jsonError(404, "Pembicara tidak ditemukan.");
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Nama paling panjang 60 huruf.");

  // Row Level Security memastikan hanya pemilik rekaman yang bisa mengubahnya.
  const updated = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .update(recordingSpeakers)
      .set({ name: parsed.data.name })
      .where(and(eq(recordingSpeakers.recordingId, id), eq(recordingSpeakers.speaker, speaker)))
      .returning({ speaker: recordingSpeakers.speaker }),
  );
  if (updated.length === 0) return jsonError(404, "Pembicara tidak ditemukan.");
  return Response.json({ speaker, name: parsed.data.name });
}
