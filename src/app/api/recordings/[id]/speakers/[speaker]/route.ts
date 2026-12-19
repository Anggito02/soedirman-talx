import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { renameSpeaker } from "@/lib/recordings/store";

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
  const { id, speaker: speakerText } = params;
  const speaker = Number(speakerText);
  if (!isUuid(id) || !Number.isInteger(speaker) || speaker < 0 || speaker > 1000) {
    return jsonError(404, "Pembicara tidak ditemukan.");
  }
  const parsed = await parseBody(request, bodySchema);
  if (!parsed.success) return jsonError(400, "Nama paling panjang 60 huruf.");

  if (!(await renameSpeaker(db, user.id, id, speaker, parsed.data.name))) return jsonError(404, "Pembicara tidak ditemukan.");
  return Response.json({ speaker, name: parsed.data.name });
});
