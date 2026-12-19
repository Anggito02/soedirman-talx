import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { readRecapFile } from "@/lib/pipeline/recap-store";
import { serveAudioFile } from "@/lib/recordings/audio-response";

/** Memutar atau mengunduh rekap suara. Mendukung Range. */
export const GET = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekap tidak ditemukan.");
  const recap = await readRecapFile(db, user.id, id);
  if (!recap) return jsonError(404, "Rekap tidak ditemukan.");

  const download = new URL(request.url).searchParams.has("unduh");
  const filename = `Rekap ${recap.title}`.replace(/[^\p{L}\p{N} ._-]+/gu, "").slice(0, 80).trim() || "Rekap";
  const response = await serveAudioFile(
    request,
    { key: recap.key, size: recap.size, mime: "audio/wav" },
    download
      ? { "content-disposition": `attachment; filename="rekap.wav"; filename*=UTF-8''${encodeURIComponent(filename)}.wav` }
      : {},
  );
  return response ?? jsonError(404, "Rekap tidak ditemukan.");
});
