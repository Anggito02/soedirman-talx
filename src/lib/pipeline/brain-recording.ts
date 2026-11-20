import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { summaryJobs } from "@/lib/db/schema";
import type { BrainFocus } from "./prompts";

/**
 * Akses database untuk summary sebuah rekaman versi brain tertentu (tahap 6 per brain, docs/PLAN.md bagian 14,
 * potongan keenam), atas nama pemilik. Hasilnya disimpan di `summaries`; statusnya di `summary_jobs`.
 */

const brainRow = z.object({
  type: z.enum(["main", "private", "collective"]),
  name: z.string(),
  topic: z.string().nullable(),
  description: z.string().nullable(),
  member: z.boolean(),
});

/** Brain tujuan, bila milik pemilik, bukan Main Brain, dan memuat rekaman itu. `null` bila tidak memenuhi. */
export async function loadBrainFocus(
  databaseUrl: string,
  ownerId: string,
  brainId: string,
  recordingId: string,
): Promise<BrainFocus | null> {
  const rows = await readAsUser(
    databaseUrl,
    ownerId,
    (sql) => sql`select b.type, b.name, b.topic, b.description,
                        exists (select 1 from brain_recordings br where br.brain_id = b.id and br.recording_id = ${recordingId}) as member
                 from brains b where b.id = ${brainId}`,
  );
  const row = brainRow.safeParse(rows[0]);
  if (!row.success || row.data.type === "main" || !row.data.member) return null;
  return { name: row.data.name, topic: row.data.topic, description: row.data.description };
}

export async function updateSummaryJob(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  brainId: string,
  patch: { status: "processing" | "done" | "failed"; error?: string | null },
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) =>
    tx
      .update(summaryJobs)
      .set({ status: patch.status, error: patch.error ?? null, updatedAt: new Date() })
      .where(and(eq(summaryJobs.recordingId, recordingId), eq(summaryJobs.brainId, brainId))),
  );
}
