import { env } from "cloudflare:workers";
import { getSessionUser, type SessionUser } from "@/lib/auth/server";

/** Kebutuhan bersama rute API rekaman. Hanya untuk kode server. */

export function databaseUrl(): string {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL belum diisi");
  return url;
}

export function jsonError(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
}

/** Pengguna dari sesi server, atau balasan 401 yang siap dikembalikan. */
export async function requireUser(): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  return user ?? jsonError(401, "Silakan masuk dulu.");
}

/** Lokasi audio di R2. Tidak pernah memakai nama file dari pengguna (docs/PLAN.md bagian 12). */
export function chunkKey(ownerId: string, recordingId: string, seq: number): string {
  return `rekaman/${encodeURIComponent(ownerId)}/${recordingId}/${seq}`;
}

export function chunkPrefix(ownerId: string, recordingId: string): string {
  return `rekaman/${encodeURIComponent(ownerId)}/${recordingId}/`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** Memulai alur pemrosesan untuk satu rekaman. */
export async function startPipeline(recordingId: string, ownerId: string): Promise<string> {
  const instance = await env.PIPELINE.create({
    id: `${recordingId}-${Date.now()}`,
    params: { recordingId, ownerId },
  });
  return instance.id;
}
