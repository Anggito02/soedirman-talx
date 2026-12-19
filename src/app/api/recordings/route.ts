import { env } from "cloudflare:workers";
import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError } from "@/lib/api/server";
import { getAccount } from "@/lib/account/bootstrap";
import { recordingQuotaExceeded } from "@/lib/quota/route";
import { insertRecording } from "@/lib/recordings/store";

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  sessionType: z.enum(["learning", "interview", "meeting", "other"]),
  source: z.enum(["recorded", "uploaded"]),
  languageHint: z.enum(["id", "jv", "su"]).nullable().optional(),
  originalFilename: z.string().trim().max(255).nullable().optional(),
  recordedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  layout: z.enum(["standalone", "stream"]).optional(),
  // Brain tambahan selain Main Brain (docs/PLAN.md bagian 26).
  brainIds: z.array(z.uuid()).max(50).optional(),
  // Masuk Main Brain (bagian 30). Klien lama tidak mengirimnya, jadi bawaannya tetap masuk.
  mainBrain: z.boolean().optional(),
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
export const POST = userRoute(async ({ request, user, db }) => {
  const parsed = await parseBody(request, createSchema);
  if (!parsed.success) return jsonError(400, "Data rekaman tidak lengkap.");
  const input = parsed.data;
  const account = await getAccount(db, user);
  const layout = decideLayout(input.layout, input.languageHint ?? null);
  const id = await insertRecording(db, user.id, {
    title: input.title,
    sessionType: input.sessionType,
    source: input.source,
    languageHint: input.languageHint ?? null,
    originalFilename: input.originalFilename ?? null,
    recordedAt: input.recordedAt ? new Date(input.recordedAt) : null,
    layout,
    mainBrainId: account.mainBrain.id,
    inMainBrain: input.mainBrain !== false,
    brainIds: input.brainIds ?? [],
  });
  if (id === null) return recordingQuotaExceeded();
  return Response.json({ id, layout }, { status: 201 });
});
