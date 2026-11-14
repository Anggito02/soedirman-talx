import { createNeonAuth, type NeonAuth } from "@neondatabase/auth/next/server";
import { cookies } from "next/headers";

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

/** Awalan nama cookie sesi Neon Auth (`__Secure-neon-auth.session_token` dan kawan-kawan). */
const SESSION_COOKIE_PREFIX = "__Secure-neon-auth.";

/**
 * Pengguna yang sedang masuk, atau `null`. Dipakai di halaman dan rute sebelum membaca data.
 *
 * Tanpa cookie sesi, hasilnya pasti `null`, jadi panggilan ke Neon Auth dilewati. Cookie hanya
 * dipakai untuk memutuskan perlu bertanya atau tidak; identitas tetap dari Neon Auth.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  if (!store.getAll().some((c) => c.name.startsWith(SESSION_COOKIE_PREFIX) && c.name.includes("session"))) {
    return null;
  }
  const { data: session } = await getAuth().getSession();
  const user = session?.user;
  if (!user) return null;
  return { id: user.id, name: user.name || user.email, email: user.email };
}
