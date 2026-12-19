import { env } from "cloudflare:workers";

/** Kebutuhan server khusus rekaman. Yang dipakai semua rute ada di `@/lib/api/server`. */

export { chunkKey, chunkPrefix } from "./keys";

/** Memulai alur pemrosesan untuk satu rekaman; `resummarize` menyusun ulang summary dasar (docs/PLAN.md bagian 30). */
export async function startPipeline(recordingId: string, ownerId: string, options: { resummarize?: boolean } = {}): Promise<string> {
  const instance = await env.PIPELINE.create({
    id: `${recordingId}-${Date.now()}`,
    params: { recordingId, ownerId, ...(options.resummarize ? { resummarize: true } : {}) },
  });
  return instance.id;
}
