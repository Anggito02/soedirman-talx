import { and, eq, sql } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { feedback, summaries } from "@/lib/db/schema";
import { feedbackSchema } from "@/lib/feedback/schemas";
import { PROMPT_VERSION } from "@/lib/pipeline/prompts";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Menyimpan (atau mengganti) penilaian pengguna atas summary sebuah rekaman. */
export async function PUT(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const parsed = feedbackSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Penilaian tidak valid.");

  const saved = await withUser(databaseUrl(), user.id, async (tx) => {
    // Hanya rekaman yang punya summary yang bisa dinilai; RLS memastikan rekamannya milik pengguna.
    const [summary] = await tx.select({ id: summaries.id }).from(summaries).where(eq(summaries.recordingId, id)).limit(1);
    if (!summary) return false;
    await tx
      .insert(feedback)
      .values({ ownerId: user.id, recordingId: id, ...parsed.data, promptVersion: PROMPT_VERSION })
      .onConflictDoUpdate({
        target: [feedback.ownerId, feedback.recordingId],
        targetWhere: sql`recording_id is not null`,
        set: { ...parsed.data, promptVersion: PROMPT_VERSION, updatedAt: new Date() },
      });
    return true;
  }).catch(() => false);
  if (!saved) return jsonError(404, "Summary rekaman ini belum ada.");
  return Response.json({ ok: true });
}

/** Menghapus penilaian. */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  await withUser(databaseUrl(), user.id, (tx) =>
    tx.delete(feedback).where(and(eq(feedback.recordingId, id), eq(feedback.ownerId, user.id))),
  );
  return new Response(null, { status: 204 });
}
