import { env } from "cloudflare:workers";
import { userRoute } from "@/lib/api/route";
import { isUuid, jsonError } from "@/lib/api/server";
import { AUDIO_HEADERS, rangeNotSatisfiable } from "@/lib/recordings/audio-response";
import { parseRange, sliceAcross } from "@/lib/recordings/range";
import { listAudioFiles } from "@/lib/recordings/store";

/**
 * Memutar rekaman satu aliran (docs/PLAN.md bagian 19) sebagai satu berkas: potongan-potongannya
 * disambung berurutan tanpa dimuat ke memori. Mendukung Range supaya pemutar bisa melompat.
 */
export const GET = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  const { id } = params;
  if (!isUuid(id)) return jsonError(404, "Audio tidak ditemukan.");

  const chunks = await listAudioFiles(db, user.id, id);
  if (chunks.length === 0) return jsonError(404, "Audio tidak ditemukan.");

  const total = chunks.reduce((sum, c) => sum + c.size, 0);
  const range = parseRange(request.headers.get("range"), total);
  if (range === "invalid") {
    return rangeNotSatisfiable(total);
  }
  const start = range ? range.start : 0;
  const end = range ? range.end : total - 1;
  const slices = sliceAcross(
    chunks.map((c) => c.size),
    start,
    end,
  );

  const { readable, writable } = new FixedLengthStream(end - start + 1);
  void (async () => {
    try {
      for (const slice of slices) {
        const object = await env.AUDIO.get(chunks[slice.index].key, {
          range: { offset: slice.offset, length: slice.length },
        });
        if (!object) throw new Error("potongan audio hilang");
        await object.body.pipeTo(writable, { preventClose: true });
      }
      await writable.close();
    } catch (cause) {
      await writable.abort(cause).catch(() => {});
    }
  })();

  const headers = new Headers({
    "content-type": chunks[0].mime,
    ...AUDIO_HEADERS,
    "content-length": String(end - start + 1),
  });
  if (!range) return new Response(readable, { headers });
  headers.set("content-range", `bytes ${start}-${end}/${total}`);
  return new Response(readable, { status: 206, headers });
});
