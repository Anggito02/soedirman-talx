import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { withUser } from "@/lib/db/client";
import { brainSummaries, feedback, summaries } from "@/lib/db/schema";
import { PROMPT_VERSION } from "@/lib/pipeline/prompts";
import type { feedbackSchema } from "./schemas";

/** Menyimpan dan menghapus penilaian pengguna atas summary. Tunduk pada Row Level Security. */

type Feedback = z.output<typeof feedbackSchema>;

/** Summary sebuah rekaman, atau summary gabungan sebuah brain. */
export type FeedbackTarget = { recordingId: string } | { brainId: string };

/** Menyimpan (atau mengganti) penilaian. `false` bila summary yang dinilai belum ada. */
export async function saveFeedback(databaseUrl: string, userId: string, target: FeedbackTarget, value: Feedback): Promise<boolean> {
  return withUser(databaseUrl, userId, async (tx) => {
    const [summary] =
      "recordingId" in target
        ? await tx.select({ id: summaries.id }).from(summaries).where(eq(summaries.recordingId, target.recordingId)).limit(1)
        : await tx
            .select({ id: brainSummaries.brainId })
            .from(brainSummaries)
            .where(and(eq(brainSummaries.brainId, target.brainId), eq(brainSummaries.status, "done")));
    if (!summary) return false;
    const row = { ...value, promptVersion: PROMPT_VERSION };
    await tx
      .insert(feedback)
      .values({ ownerId: userId, ...target, ...row })
      .onConflictDoUpdate({
        ...("recordingId" in target
          ? { target: [feedback.ownerId, feedback.recordingId], targetWhere: sql`recording_id is not null` }
          : { target: [feedback.ownerId, feedback.brainId], targetWhere: sql`brain_id is not null` }),
        set: { ...row, updatedAt: new Date() },
      });
    return true;
  });
}

export async function deleteFeedback(databaseUrl: string, userId: string, target: FeedbackTarget): Promise<void> {
  const sameTarget = "recordingId" in target ? eq(feedback.recordingId, target.recordingId) : eq(feedback.brainId, target.brainId);
  await withUser(databaseUrl, userId, (tx) => tx.delete(feedback).where(and(sameTarget, eq(feedback.ownerId, userId))));
}
