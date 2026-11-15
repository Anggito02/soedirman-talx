import { env } from "cloudflare:workers";
import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import { parseRange, sliceAcross } from "@/lib/recordings/range";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/**
 * Memutar rekaman satu aliran (docs/PLAN.md bagian 19) sebagai satu berkas: potongan-potongannya
 * disambung berurutan tanpa dimuat ke memori. Mendukung Range supaya pemutar bisa melompat.
 */
export async function GET(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Audio tidak ditemukan.");

  // Hak akses dari Row Level Security: baris potongan hanya terlihat oleh pemilik rekamannya.
  const rows = await readAsUser(
    databaseUrl(),
    user.id,
    (sql) => sql`select r2_key as key, mime_type as mime, size_bytes as size
                 from recording_chunks where recording_id = ${id} order by seq`,
  );
  const chunks = z.array(z.object({ key: z.string(), mime: z.string(), size: z.coerce.number() })).parse(rows);
  if (chunks.length === 0) return jsonError(404, "Audio tidak ditemukan.");

  const total = chunks.reduce((sum, c) => sum + c.size, 0);
  const range = parseRange(request.headers.get("range"), total);
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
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
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-length": String(end - start + 1),
  });
  if (!range) return new Response(readable, { headers });
  headers.set("content-range", `bytes ${start}-${end}/${total}`);
  return new Response(readable, { status: 206, headers });
}
