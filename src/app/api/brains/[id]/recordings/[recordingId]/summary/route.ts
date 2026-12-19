import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { readVersionStatus, requestBrainVersion } from "@/lib/brains/versions";
import { loadBrainFocus } from "@/lib/pipeline/brain-recording";
import { aiQuotaExceeded } from "@/lib/quota/route";

/** Status penyusunan summary rekaman versi brain ini, untuk dipantau halaman rekaman. */
export const GET = userRoute<{ id: string; recordingId: string }>(async ({ params, user, db }) => {
  const { id, recordingId } = params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Tidak ditemukan.");
  const status = await readVersionStatus(db, user.id, id, recordingId);
  return status ? jsonNoStore(status) : jsonError(404, "Tidak ditemukan.");
});

/**
 * Menyusun (atau menyusun ulang) summary rekaman versi brain ini dari ekstraksi yang sudah ada. Boleh oleh pemilik
 * Private Brain, atau `editor`/`owner` Collective Brain.
 */
export const POST = userRoute<{ id: string; recordingId: string }>(async ({ params, user, db }) => {
  const { id, recordingId } = params;
  if (!isUuid(id) || !isUuid(recordingId)) return jsonError(404, "Tidak ditemukan.");
  const target = await loadBrainFocus(db, user.id, id, recordingId);
  if (!target) return jsonError(404, "Rekaman ini tidak ada di brain tersebut, atau kamu tidak boleh menyusunnya.");

  const result = await requestBrainVersion(db, user.id, id, recordingId);
  if (result === "quota") return aiQuotaExceeded();
  if (result === "busy") return jsonError(409, "Summary versi brain ini sedang disusun.");
  if (result === "cooldown") return jsonError(429, "Summary versi brain ini baru saja disusun. Tunggu satu menit sebelum menyusun ulang.");
  if (result === "failed") return jsonError(502, "Penyusunan tidak bisa dimulai. Coba lagi.");
  return Response.json({ status: "processing" }, { status: 202 });
});
