import { and, eq, sql } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { brainSummaries, feedback } from "@/lib/db/schema";
import { feedbackSchema } from "@/lib/feedback/schemas";
import { PROMPT_VERSION } from "@/lib/pipeline/prompts";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Menyimpan (atau mengganti) penilaian pengguna atas summary gabungan sebuah brain. */
export async function PUT(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  const parsed = feedbackSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Penilaian tidak valid.");

  const saved = await withUser(databaseUrl(), user.id, async (tx) => {
    const [summary] = await tx
      .select({ brainId: brainSummaries.brainId })
      .from(brainSummaries)
      .where(and(eq(brainSummaries.brainId, id), eq(brainSummaries.status, "done")));
    if (!summary) return false;
    await tx
      .insert(feedback)
      .values({ ownerId: user.id, brainId: id, ...parsed.data, promptVersion: PROMPT_VERSION })
      .onConflictDoUpdate({
        target: [feedback.ownerId, feedback.brainId],
        targetWhere: sql`brain_id is not null`,
        set: { ...parsed.data, promptVersion: PROMPT_VERSION, updatedAt: new Date() },
      });
    return true;
  }).catch(() => false);
  if (!saved) return jsonError(404, "Summary brain ini belum selesai disusun.");
  return Response.json({ ok: true });
}

/** Menghapus penilaian. */
export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Brain tidak ditemukan.");
  await withUser(databaseUrl(), user.id, (tx) =>
    tx.delete(feedback).where(and(eq(feedback.brainId, id), eq(feedback.ownerId, user.id))),
  );
  return new Response(null, { status: 204 });
}
