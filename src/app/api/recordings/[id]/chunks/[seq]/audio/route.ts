import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { recordingChunks } from "@/lib/db/schema";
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
  const [chunk] = await withUser(databaseUrl(), user.id, (tx) =>
    tx
      .select({ key: recordingChunks.r2Key, mime: recordingChunks.mimeType, size: recordingChunks.sizeBytes })
      .from(recordingChunks)
      .where(and(eq(recordingChunks.recordingId, id), eq(recordingChunks.seq, seq))),
  );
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
