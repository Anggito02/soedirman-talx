import { env } from "cloudflare:workers";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { summaryJobs } from "@/lib/db/schema";
import { returnAiQuota, takeAiQuota } from "@/lib/quota/store";
import { updateSummaryJob } from "@/lib/pipeline/brain-recording";

/**
 * Memulai penyusunan summary sebuah rekaman versi brain tertentu (tahap 6 per brain). Hanya untuk kode server.
 * Hak akses (brain boleh disunting dan memuat rekaman itu) diperiksa pemanggil lewat `loadBrainFocus`, dan
 * dijaga lagi oleh Row Level Security `summary_jobs`.
 */

/** Penyusunan yang "sedang berjalan" selama ini dianggap macet (lebih lama dari waktu terburuk satu langkah AI). */
const STALE_MS = 35 * 60_000;
/** Jeda minimal sebelum menyusun ulang, supaya klik berulang tidak menghabiskan jatah Workers AI. */
const COOLDOWN_MS = 60_000;

export type StartResult = "started" | "busy" | "cooldown" | "failed";

/** Penyusunan atas permintaan pengguna: memakai satu jatah harian, yang kembali bila penyusunannya tidak jadi dimulai. */
export async function requestBrainVersion(
  databaseUrl: string,
  userId: string,
  brainId: string,
  recordingId: string,
): Promise<StartResult | "quota"> {
  if (!(await takeAiQuota(databaseUrl, userId))) return "quota";
  const result = await startBrainVersion(databaseUrl, userId, brainId, recordingId);
  if (result !== "started") await returnAiQuota(databaseUrl, userId);
  return result;
}

export async function startBrainVersion(
  databaseUrl: string,
  userId: string,
  brainId: string,
  recordingId: string,
): Promise<StartResult> {
  // Klaim atomik: dua klik bersamaan hanya menjalankan satu penyusunan.
  const claimed = await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(summaryJobs)
      .values({ recordingId, brainId, status: "processing" })
      .onConflictDoUpdate({
        target: [summaryJobs.recordingId, summaryJobs.brainId],
        set: { status: "processing", error: null, updatedAt: new Date() },
        setWhere: sql`(${summaryJobs.status} <> 'processing' and ${summaryJobs.updatedAt} < ${new Date(Date.now() - COOLDOWN_MS)})
                      or ${summaryJobs.updatedAt} < ${new Date(Date.now() - STALE_MS)}`,
      })
      .returning({ status: summaryJobs.status }),
  );
  if (claimed.length === 0) {
    const rows = await readAsUser(
      databaseUrl,
      userId,
      (q) => q`select status from summary_jobs where brain_id = ${brainId} and recording_id = ${recordingId}`,
    );
    const current = z.array(z.object({ status: z.string() })).parse(rows)[0];
    return current?.status === "processing" ? "busy" : "cooldown";
  }
  try {
    await env.BRAIN.create({
      id: `${brainId}-${recordingId}-versi-${Date.now()}`,
      params: { brainId, ownerId: userId, recordingId },
    });
  } catch {
    await updateSummaryJob(databaseUrl, userId, recordingId, brainId, { status: "failed", error: "Penyusunan tidak bisa dimulai. Coba lagi." });
    return "failed";
  }
  return "started";
}
