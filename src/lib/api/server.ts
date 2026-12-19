import { env } from "cloudflare:workers";
import { getSessionUser, type SessionUser } from "@/lib/auth/server";

/** Kebutuhan bersama semua rute API. Hanya untuk kode server. */

export function databaseUrl(): string {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL belum diisi");
  return url;
}

export function jsonError(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
}

/** Balasan JSON yang tidak boleh disimpan cache. */
export function jsonNoStore(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

/** Pengguna dari sesi server, atau balasan 401 yang siap dikembalikan. */
export async function requireUser(): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  return user ?? jsonError(401, "Silakan masuk dulu.");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}
