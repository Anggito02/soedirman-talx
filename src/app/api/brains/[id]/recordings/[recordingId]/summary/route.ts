import { env } from "cloudflare:workers";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { summaryJobs } from "@/lib/db/schema";
import { loadBrainFocus, updateSummaryJob } from "@/lib/pipeline/brain-recording";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; recordingId: string }> };

/** Penyusunan yang "sedang berjalan" selama ini dianggap macet (lebih lama dari waktu terburuk satu langkah AI). */
const STALE_MS = 35 * 60_000;
/** Jeda minimal sebelum menyusun ulang, supaya klik berulang tidak menghabiskan jatah Workers AI. */
const COOLDOWN_MS = 60_000;

const statusRow = z.object({ status: z.enum(["processing", "done", "failed"]), error: z.string().nullable() });

/** Status penyusunan summary rekaman versi brain ini, untuk dipantau halaman rekaman. */
export async function GET(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, recordingId } = await params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Tidak ditemukan.");
  const rows = await readAsUser(
    databaseUrl(),
    user.id,
    (q) => q`select status, error from summary_jobs where brain_id = ${id} and recording_id = ${recordingId}`,
  );
  const row = statusRow.safeParse(rows[0]);
  if (!row.success) return jsonError(404, "Tidak ditemukan.");
  return Response.json(row.data, { headers: { "cache-control": "no-store" } });
}

/** Menyusun (atau menyusun ulang) summary rekaman versi brain ini dari ekstraksi yang sudah ada. */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, recordingId } = await params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Tidak ditemukan.");
  const db = databaseUrl();
  const focus = await loadBrainFocus(db, user.id, id, recordingId);
  if (!focus) return jsonError(404, "Rekaman ini tidak ada di brain tersebut.");

  // Klaim atomik: dua klik bersamaan hanya menjalankan satu penyusunan.
  const claimed = await withUser(db, user.id, (tx) =>
    tx
      .insert(summaryJobs)
      .values({ recordingId, brainId: id, status: "processing" })
      .onConflictDoUpdate({
        target: [summaryJobs.recordingId, summaryJobs.brainId],
        set: { status: "processing", error: null, updatedAt: new Date() },
        setWhere: sql`(${summaryJobs.status} <> 'processing' and ${summaryJobs.updatedAt} < ${new Date(Date.now() - COOLDOWN_MS)})
                      or ${summaryJobs.updatedAt} < ${new Date(Date.now() - STALE_MS)}`,
      })
      .returning({ brainId: summaryJobs.brainId }),
  );
  if (claimed.length === 0) {
    const rows = await readAsUser(
      db,
      user.id,
      (q) => q`select status, error from summary_jobs where brain_id = ${id} and recording_id = ${recordingId}`,
    );
    const current = statusRow.safeParse(rows[0]);
    if (current.success && current.data.status === "processing") return jsonError(409, "Summary versi brain ini sedang disusun.");
    return jsonError(429, "Summary versi brain ini baru saja disusun. Tunggu satu menit sebelum menyusun ulang.");
  }

  try {
    await env.BRAIN.create({
      id: `${id}-${recordingId}-versi-${Date.now()}`,
      params: { brainId: id, ownerId: user.id, recordingId },
    });
  } catch {
    await updateSummaryJob(db, user.id, recordingId, id, { status: "failed", error: "Penyusunan tidak bisa dimulai. Coba lagi." });
    return jsonError(502, "Penyusunan tidak bisa dimulai. Coba lagi.");
  }
  return Response.json({ status: "processing" }, { status: 202 });
}
