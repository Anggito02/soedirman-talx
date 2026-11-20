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
  context_summary: z.string().nullable(),
  member: z.boolean(),
  can_edit: z.boolean(),
});

export interface BrainTarget {
  focus: BrainFocus;
  type: "private" | "collective";
  /** Konteks brain itu sendiri; dipakai Collective Brain sebagai pengganti konteks Main Brain (aturan 7). */
  contextSummary: string | null;
}

/**
 * Brain tujuan, bila pengguna boleh menyuntingnya (pemilik, atau `editor`/`owner` Collective Brain), bukan Main
 * Brain, dan memuat rekaman itu. `null` bila tidak memenuhi.
 */
export async function loadBrainFocus(
  databaseUrl: string,
  userId: string,
  brainId: string,
  recordingId: string,
): Promise<BrainTarget | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select b.type, b.name, b.topic, b.description, b.context_summary,
                        recording_in_brain(${recordingId}, b.id) as member,
                        can_edit_brain(b.id) as can_edit
                 from brains b where b.id = ${brainId}`,
  );
  const row = brainRow.safeParse(rows[0]);
  if (!row.success || row.data.type === "main" || !row.data.member || !row.data.can_edit) return null;
  return {
    focus: { name: row.data.name, topic: row.data.topic, description: row.data.description },
    type: row.data.type,
    contextSummary: row.data.context_summary,
  };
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
