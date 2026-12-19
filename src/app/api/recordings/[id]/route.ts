import { env } from "cloudflare:workers";
import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError, jsonNoStore } from "@/lib/api/server";
import { chunkPrefix } from "@/lib/recordings/server";
import { deleteRecordingRow, readProgress } from "@/lib/recordings/store";

/** Status pemrosesan, untuk halaman rekaman yang memantau kemajuan. */
export const GET = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const progress = await readProgress(db, user.id, id);
  return progress ? jsonNoStore(progress) : jsonError(404, "Rekaman tidak ditemukan.");
});

/** Menghapus rekaman beserta audio dan semua turunannya (docs/PLAN.md bagian 12). */
export const DELETE = userRoute<{ id: string }>(async ({ params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Rekaman tidak ditemukan.");
  if (!(await deleteRecordingRow(db, user.id, id))) return jsonError(404, "Rekaman tidak ditemukan.");
  // Audio dihapus setelah barisnya, supaya rekaman tidak pernah menunjuk ke audio yang sudah hilang.
  const prefix = chunkPrefix(user.id, id);
  let cursor: string | undefined;
  do {
    const page = await env.AUDIO.list({ prefix, cursor });
    if (page.objects.length > 0) await env.AUDIO.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return new Response(null, { status: 204 });
});
