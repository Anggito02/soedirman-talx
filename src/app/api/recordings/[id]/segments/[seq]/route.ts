import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { brains, transcriptSegments } from "@/lib/db/schema";
import { learnFromCorrection } from "@/lib/glossary/learn";
import { correctSegmentSchema } from "@/lib/glossary/schemas";
import { upsertLearnedTerms } from "@/lib/glossary/store";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; seq: string }> };

/**
 * Mengoreksi teks satu bagian transkrip. Teks asli tetap tersimpan (`text`); koreksi masuk ke `edited_text`.
 * Kata yang diganti dipelajari ke kamus Main Brain pemilik (docs/PLAN.md bagian 10), dipakai pada transkripsi berikutnya.
 */
export async function PATCH(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, seq: seqText } = await params;
  const seq = Number(seqText);
  if (!isUuid(id) || !Number.isInteger(seq) || seq < 0) return jsonError(404, "Bagian transkrip tidak ditemukan.");
  const parsed = correctSegmentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Teks tidak valid.");
  const text = parsed.data.text;

  const result = await withUser(databaseUrl(), user.id, async (tx) => {
    const [segment] = await tx
      .select({ text: transcriptSegments.text, edited: transcriptSegments.editedText })
      .from(transcriptSegments)
      .where(and(eq(transcriptSegments.recordingId, id), eq(transcriptSegments.seq, seq)));
    if (!segment) return null;
    const shown = segment.edited ?? segment.text;
    // Sama dengan teks asli berarti koreksi dibatalkan.
    // Anggota Collective Brain bisa membaca transkrip, tetapi hanya pemilik rekaman yang mengubahnya (RLS).
    const changed = await tx
      .update(transcriptSegments)
      .set({ editedText: text === segment.text ? null : text, isUncertain: false })
      .where(and(eq(transcriptSegments.recordingId, id), eq(transcriptSegments.seq, seq)))
      .returning({ seq: transcriptSegments.seq });
    if (changed.length === 0) return null;
    // Mengembalikan teks ke aslinya adalah pembatalan, bukan koreksi baru: tidak ada yang dipelajari.
    const learned = text === segment.text ? [] : learnFromCorrection(shown, text);
    if (learned.length > 0) {
      const [main] = await tx
        .select({ id: brains.id })
        .from(brains)
        .where(and(eq(brains.ownerId, user.id), eq(brains.type, "main")));
      if (main) {
        await upsertLearnedTerms(tx, main.id, learned);
      }
    }
    return { text, learned: learned.length };
  });
  if (!result) return jsonError(404, "Bagian transkrip tidak ditemukan.");
  return Response.json(result);
}
