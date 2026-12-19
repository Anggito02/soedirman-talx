import { env } from "cloudflare:workers";
import { z } from "zod";
import { getAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { eq, sql } from "drizzle-orm";
import { brainRecordings, profiles, recordings } from "@/lib/db/schema";
import { recordingQuotaExceeded } from "@/lib/quota/route";
import { takeRecordingQuota } from "@/lib/quota/store";
import { databaseUrl, jsonError, requireUser } from "@/lib/recordings/server";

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
    if (!(await takeRecordingQuota(tx, user.id))) return null;
    // Summary langsung diminta hanya bila "Buat summary otomatis" menyala (docs/PLAN.md bagian 29). Kolomnya selalu
    // diisi di sini, karena bawaan kolom (now()) hanya untuk rekaman dari kode lama.
    const [profile] = await tx.select({ autoSummary: profiles.autoSummary }).from(profiles).where(eq(profiles.id, user.id));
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
        summaryRequestedAt: profile?.autoSummary ? new Date() : null,
        ...(input.recordedAt ? { recordedAt: new Date(input.recordedAt) } : {}),
      })
      .returning({ id: recordings.id });
    // Rekaman masuk Main Brain pemiliknya bila dipilih (bawaannya ya, docs/PLAN.md bagian 30), ditambah brain pilihan
    // yang boleh ia sunting (aturan 4). Brain yang tidak boleh disunting atau sudah dihapus dilewati, supaya rekaman
    // tetap bisa dimulai. Rekaman boleh tidak masuk brain mana pun.
    const requested = [...new Set(input.brainIds ?? [])].filter((b) => b !== account.mainBrain.id);
    const allowed = requested.length
      ? z
          .array(z.object({ id: z.string() }))
          .parse(
            (
              await tx.execute(sql`select b.id from brains b
                                   where b.id in (${sql.join(requested.map((b) => sql`${b}::uuid`), sql`, `)})
                                     and b.type <> 'main' and brain_role(b.id) in ('owner', 'editor')`)
            ).rows,
          )
          .map((r) => r.id)
      : [];
    const targets = [...(input.mainBrain === false ? [] : [account.mainBrain.id]), ...allowed];
    if (targets.length > 0) {
      await tx.insert(brainRecordings).values(targets.map((brainId) => ({ brainId, recordingId: row.id, addedBy: user.id })));
    }
    return row.id;
  });
  if (id === null) return recordingQuotaExceeded();
  return Response.json({ id, layout }, { status: 201 });
}
