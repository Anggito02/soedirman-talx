import { env } from "cloudflare:workers";
import { z } from "zod";
import { getAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { brainRecordings, recordings } from "@/lib/db/schema";
import { databaseUrl, jsonError, requireUser } from "@/lib/recordings/server";

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  sessionType: z.enum(["learning", "interview", "meeting", "other"]),
  source: z.enum(["recorded", "uploaded"]),
  languageHint: z.enum(["id", "jv", "su"]).nullable().optional(),
  originalFilename: z.string().trim().max(255).nullable().optional(),
  recordedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  layout: z.enum(["standalone", "stream"]).optional(),
});

/**
 * Tata letak satu aliran hanya dipakai bila transkripsinya Deepgram (docs/PLAN.md bagian 19); bahasa
 * Jawa dan Sunda tetap Whisper, yang butuh potongan berdiri sendiri.
 */
function decideLayout(requested: "standalone" | "stream" | undefined, languageHint: string | null) {
  const deepgram = Boolean(env.DEEPGRAM_API_KEY) && languageHint !== "jv" && languageHint !== "su";
  return requested === "stream" && deepgram ? "stream" : "standalone";
}

/** Membuat rekaman kosong; audionya menyusul lewat PUT /api/recordings/[id]/chunks/[seq]. */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Data rekaman tidak lengkap.");
  const input = parsed.data;
  const db = databaseUrl();
  const account = await getAccount(db, user);
  const layout = decideLayout(input.layout, input.languageHint ?? null);
  const id = await withUser(db, user.id, async (tx) => {
    const [row] = await tx
      .insert(recordings)
      .values({
        ownerId: user.id,
        title: input.title,
        sessionType: input.sessionType,
        source: input.source,
        languageHint: input.languageHint ?? null,
        originalFilename: input.originalFilename ?? null,
        layout,
        ...(input.recordedAt ? { recordedAt: new Date(input.recordedAt) } : {}),
      })
      .returning({ id: recordings.id });
    // Fase 1: setiap rekaman masuk Main Brain pemiliknya.
    await tx.insert(brainRecordings).values({ brainId: account.mainBrain.id, recordingId: row.id, addedBy: user.id });
    return row.id;
  });
  return Response.json({ id, layout }, { status: 201 });
}
