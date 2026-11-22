import { createNeonAuth, type NeonAuth } from "@neondatabase/auth/next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { hasSessionCookie } from "./session-cookie";

/**
 * Login memakai Neon Auth (Better Auth yang dikelola Neon). Pengguna dan sesi tersimpan di
 * schema `neon_auth` pada database yang sama; hitungan sandi dan email verifikasi dikerjakan
 * Neon, bukan Worker ini.
 *
 * Dibuat saat pertama dipakai, bukan saat modul dimuat, supaya build tidak butuh rahasia.
 */
let instance: NeonAuth | undefined;

export function getAuth(): NeonAuth {
  if (instance) return instance;
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!baseUrl || !secret) {
    throw new Error("NEON_AUTH_BASE_URL dan NEON_AUTH_COOKIE_SECRET belum diisi (lihat .env.example)");
  }
  instance = createNeonAuth({ baseUrl, cookies: { secret } });
  return instance;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

/**
 * Pengguna yang sedang masuk, atau `null`. Dipakai di halaman dan rute sebelum membaca data.
 *
 * Tanpa cookie sesi, hasilnya pasti `null`, jadi panggilan ke Neon Auth dilewati. Cookie hanya
 * dipakai untuk memutuskan perlu bertanya atau tidak; identitas tetap dari Neon Auth.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  if (!hasSessionCookie(store.getAll().map((c) => c.name))) return null;
  let session: { user?: { id: string; name: string; email: string } | null } | null;
  try {
    ({ data: session } = await getAuth().getSession());
  } catch (cause) {
    // Sesi perlu diperbarui lewat cookie, padahal halaman yang sedang dirender tidak boleh menulis cookie.
    // Pembaruan dilakukan di rute khusus, lalu pengguna dikembalikan ke halaman yang sama.
    if (!isReadonlyCookieError(cause)) throw cause;
    const path = (await headers()).get("x-app-path") ?? "/beranda";
    redirect(`/api/sesi/segarkan?next=${encodeURIComponent(path)}`);
  }
  const user = session?.user;
  if (!user) return null;
  return { id: user.id, name: user.name || user.email, email: user.email };
}

function isReadonlyCookieError(cause: unknown): boolean {
  return (
    cause instanceof Error &&
    (cause.constructor.name === "ReadonlyRequestCookiesError" || cause.message.startsWith("Cookies can only be modified"))
  );
}
