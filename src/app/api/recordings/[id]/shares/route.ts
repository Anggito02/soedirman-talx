import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { SHARE_DURATION_KEYS } from "@/lib/share/durations";
import { shareTokenKey } from "@/lib/share/key";
import { createShareLink, listShareLinks, ShareError } from "@/lib/share/store";

const createSchema = z.object({
  brainId: z.uuid().nullable(),
  duration: z.enum(SHARE_DURATION_KEYS),
  anonymize: z.boolean(),
});

/** Link berbagi aktif rekaman ini yang boleh dikelola pengguna (docs/PLAN.md bagian 27). */
export const GET = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const links = await listShareLinks(db, user.id, id);
  return jsonNoStore(links);
});

/**
 * Membuat link view only. Database menyimpan hash token untuk membuka link, dan token terenkripsi supaya bisa disalin
 * lagi lewat GET /api/shares/[id] (docs/PLAN.md bagian 31).
 */
export const POST = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const parsed = await parseBody(request, createSchema);
  if (!parsed.success) return jsonError(400, "Pilihan link tidak lengkap.");
  try {
    const link = await createShareLink(db, user.id, { recordingId: id, ...parsed.data }, await shareTokenKey());
    return Response.json(link, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (cause) {
    if (cause instanceof ShareError) return jsonError(cause.status, cause.message);
    throw cause;
  }
});
