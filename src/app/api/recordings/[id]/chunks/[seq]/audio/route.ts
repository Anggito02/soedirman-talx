import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { serveAudioFile } from "@/lib/recordings/audio-response";
import { readAudioFile } from "@/lib/recordings/store";

/** Memutar satu potongan audio. Mendukung Range supaya pemutar bisa melompat ke menit tertentu. */
export const GET = userRoute<{ id: string; seq: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  const seq = Number(params.seq);
  if (!isUuid(id) || !Number.isInteger(seq) || seq < 0) return jsonError(404, "Audio tidak ditemukan.");
  const file = await readAudioFile(db, user.id, id, seq);
  const response = file && (await serveAudioFile(request, file));
  return response ?? jsonError(404, "Audio tidak ditemukan.");
});
