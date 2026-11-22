import { eq } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { brainRecordings, linkSuggestions } from "@/lib/db/schema";
import { startBrainVersion } from "@/lib/brains/versions";
import { decideSuggestion } from "@/lib/connections/store";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

const decisionSchema = z.object({ status: z.enum(["accepted", "rejected"]) });
const targetRow = z.object({ type: z.enum(["main", "private", "collective"]), status: z.string() });

/**
 * Menerima atau menolak saran koneksi. Menerima memasukkan rekaman ke brain yang disarankan (aturan 4 tetap dijaga
 * Row Level Security); untuk Collective Brain, versi timnya langsung disusun. Penolakan disimpan supaya tidak disarankan lagi.
 */
export async function PATCH(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Saran tidak ditemukan.");
  const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Pilih terima atau tolak.");
  const db = databaseUrl();
  const decided = await decideSuggestion(db, user.id, id, parsed.data.status);
  if (!decided) return jsonError(404, "Saran tidak ditemukan atau sudah diputuskan.");
  if (parsed.data.status === "rejected") return Response.json({ status: "rejected" });

  try {
    await withUser(db, user.id, (tx) =>
      tx.insert(brainRecordings).values({ brainId: decided.brainId, recordingId: decided.recordingId, addedBy: user.id }).onConflictDoNothing(),
    );
  } catch {
    // Hak menyunting brain sudah dicabut sejak saran dibuat: saran dikembalikan supaya tidak hilang diam-diam.
    await decideBack(db, user.id, id);
    return jsonError(403, "Rekaman tidak bisa dimasukkan ke brain itu lagi.");
  }
  const rows = await readAsUser(
    db,
    user.id,
    (q) => q`select b.type, r.status from brains b, recordings r where b.id = ${decided.brainId} and r.id = ${decided.recordingId}`,
  );
  const target = targetRow.safeParse(rows[0]);
  if (target.success && target.data.type === "collective" && target.data.status === "done") {
    await startBrainVersion(db, user.id, decided.brainId, decided.recordingId);
  }
  return Response.json({ status: "accepted", brainId: decided.brainId });
}

async function decideBack(db: string, userId: string, suggestionId: string): Promise<void> {
  await withUser(db, userId, (tx) => tx.update(linkSuggestions).set({ status: "pending", updatedAt: new Date() }).where(eq(linkSuggestions.id, suggestionId)));
}
