import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { listSpeakerLines } from "@/lib/recordings/queries";
import { renameSpeaker } from "@/lib/recordings/store";

function speakerOf(text: string): number | null {
  const speaker = Number(text);
  return Number.isInteger(speaker) && speaker >= 0 && speaker <= 1000 ? speaker : null;
}

/** Ucapan satu pembicara untuk tab Pembicara (docs/PLAN.md bagian 40). Anggota Collective Brain ikut bisa membaca. */
export const GET = userRoute<{ id: string; speaker: string }>(async ({ params, user, db }) => {
  const speaker = speakerOf(params.speaker);
  if (!isUuid(params.id) || speaker === null) return jsonError(404, "Pembicara tidak ditemukan.");
  return jsonNoStore({ lines: await listSpeakerLines(db, user.id, params.id, speaker) });
});

const bodySchema = z.object({
  // Kosong berarti kembali ke label bawaan "Pembicara N".
  name: z
    .string()
    .trim()
    .max(60)
    .transform((v) => v || null),
});

/** Memberi nama pada satu pembicara (docs/PLAN.md bagian 19). */
export const PATCH = userRoute<{ id: string; speaker: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  const speaker = speakerOf(params.speaker);
  if (!isUuid(id) || speaker === null) return jsonError(404, "Pembicara tidak ditemukan.");
  const parsed = await parseBody(request, bodySchema);
  if (!parsed.success) return jsonError(400, "Nama paling panjang 60 huruf.");

  if (!(await renameSpeaker(db, user.id, id, speaker, parsed.data.name))) return jsonError(404, "Pembicara tidak ditemukan.");
  return Response.json({ speaker, name: parsed.data.name });
});
