import { env } from "cloudflare:workers";
import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import { parseRange } from "@/lib/recordings/range";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string }> };

/** Memutar atau mengunduh rekap suara. Mendukung Range. */
export async function GET(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Rekap tidak ditemukan.");

  // Hak akses dari Row Level Security: baris rekap hanya terlihat oleh pemilik rekamannya.
  const rows = await readAsUser(
    databaseUrl(),
    user.id,
    (sql) => sql`select c.r2_key as key, c.size_bytes as size, r.title
                 from recaps c join recordings r on r.id = c.recording_id
                 where c.recording_id = ${id} and c.status = 'done' and c.r2_key is not null`,
  );
  const recap = z.object({ key: z.string(), size: z.coerce.number(), title: z.string() }).optional().parse(rows[0]);
  if (!recap) return jsonError(404, "Rekap tidak ditemukan.");

  const range = parseRange(request.headers.get("range"), recap.size);
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${recap.size}` } });
  }
  const object = await env.AUDIO.get(
    recap.key,
    range ? { range: { offset: range.start, length: range.end - range.start + 1 } } : {},
  );
  if (!object) return jsonError(404, "Rekap tidak ditemukan.");

  const download = new URL(request.url).searchParams.has("unduh");
  const filename = `Rekap ${recap.title}`.replace(/[^\p{L}\p{N} ._-]+/gu, "").slice(0, 80).trim() || "Rekap";
  const headers = new Headers({
    "content-type": "audio/wav",
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  });
  if (download) {
    headers.set("content-disposition", `attachment; filename="rekap.wav"; filename*=UTF-8''${encodeURIComponent(filename)}.wav`);
  }
  if (range) {
    headers.set("content-range", `bytes ${range.start}-${range.end}/${recap.size}`);
    headers.set("content-length", String(range.end - range.start + 1));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("content-length", String(recap.size));
  return new Response(object.body, { headers });
}
