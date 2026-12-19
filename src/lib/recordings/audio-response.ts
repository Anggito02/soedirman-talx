import { env } from "cloudflare:workers";
import { parseRange } from "./range";
import type { AudioFile } from "./store";

/** Header bersama semua balasan audio: hanya untuk pengguna ini, dan jenisnya tidak boleh ditebak browser. */
export const AUDIO_HEADERS = {
  "accept-ranges": "bytes",
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
} as const;

export function rangeNotSatisfiable(total: number): Response {
  return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
}

/**
 * Mengirim satu berkas audio dari R2 tanpa memuatnya ke memori. Mendukung Range supaya pemutar bisa melompat ke menit
 * tertentu. `null` bila berkasnya tidak ada.
 */
export async function serveAudioFile(request: Request, file: AudioFile, extraHeaders: Record<string, string> = {}): Promise<Response | null> {
  const range = parseRange(request.headers.get("range"), file.size);
  if (range === "invalid") return rangeNotSatisfiable(file.size);
  const object = await env.AUDIO.get(file.key, range ? { range: { offset: range.start, length: range.end - range.start + 1 } } : {});
  if (!object) return null;
  const headers = new Headers({ ...AUDIO_HEADERS, "content-type": file.mime, ...extraHeaders });
  if (range) {
    headers.set("content-range", `bytes ${range.start}-${range.end}/${file.size}`);
    headers.set("content-length", String(range.end - range.start + 1));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("content-length", String(file.size));
  return new Response(object.body, { headers });
}
