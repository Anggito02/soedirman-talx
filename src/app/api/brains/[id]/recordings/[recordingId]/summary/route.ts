import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import { requestBrainVersion } from "@/lib/brains/versions";
import { loadBrainFocus } from "@/lib/pipeline/brain-recording";
import { aiQuotaExceeded } from "@/lib/quota/route";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; recordingId: string }> };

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

/**
 * Menyusun (atau menyusun ulang) summary rekaman versi brain ini dari ekstraksi yang sudah ada. Boleh oleh pemilik
 * Private Brain, atau `editor`/`owner` Collective Brain.
 */
export async function POST(_request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, recordingId } = await params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Tidak ditemukan.");
  const db = databaseUrl();
  const target = await loadBrainFocus(db, user.id, id, recordingId);
  if (!target) return jsonError(404, "Rekaman ini tidak ada di brain tersebut, atau kamu tidak boleh menyusunnya.");

  const result = await requestBrainVersion(db, user.id, id, recordingId);
  if (result === "quota") return aiQuotaExceeded();
  if (result === "busy") return jsonError(409, "Summary versi brain ini sedang disusun.");
  if (result === "cooldown") return jsonError(429, "Summary versi brain ini baru saja disusun. Tunggu satu menit sebelum menyusun ulang.");
  if (result === "failed") return jsonError(502, "Penyusunan tidak bisa dimulai. Coba lagi.");
  return Response.json({ status: "processing" }, { status: 202 });
}
