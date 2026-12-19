import { env } from "cloudflare:workers";
import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import { parseRange } from "@/lib/recordings/range";
import { databaseUrl, isUuid, jsonError, requireUser } from "@/lib/recordings/server";

type Context = { params: Promise<{ id: string; seq: string }> };

/** Memutar satu potongan audio. Mendukung Range supaya pemutar bisa melompat ke menit tertentu. */
export async function GET(request: Request, { params }: Context) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id, seq: seqText } = await params;
  const seq = Number(seqText);
  if (!isUuid(id) || !Number.isInteger(seq) || seq < 0) return jsonError(404, "Audio tidak ditemukan.");

  // Hak akses dari Row Level Security: baris potongan hanya terlihat oleh pemilik rekamannya.
  const rows = await readAsUser(
    databaseUrl(),
    user.id,
    (sql) => sql`select r2_key as key, mime_type as mime, size_bytes as size
                 from recording_chunks where recording_id = ${id} and seq = ${seq}`,
  );
  const chunk = z.array(z.object({ key: z.string(), mime: z.string(), size: z.coerce.number() })).parse(rows)[0];
  if (!chunk) return jsonError(404, "Audio tidak ditemukan.");

  const range = parseRange(request.headers.get("range"), chunk.size);
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${chunk.size}` } });
  }
  const object = await env.AUDIO.get(chunk.key, range ? { range: { offset: range.start, length: range.end - range.start + 1 } } : {});
  if (!object) return jsonError(404, "Audio tidak ditemukan.");

  const headers = new Headers({
    "content-type": chunk.mime,
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  });
  if (range) {
    headers.set("content-range", `bytes ${range.start}-${range.end}/${chunk.size}`);
    headers.set("content-length", String(range.end - range.start + 1));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("content-length", String(chunk.size));
  return new Response(object.body, { headers });
}
