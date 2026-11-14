/**
 * Awalan nama cookie Neon Auth (konstanta `NEON_AUTH_COOKIE_PREFIX` di @neondatabase/auth, tidak
 * diekspor). Dikunci oleh tes di session-cookie.test.ts: bila paketnya mengganti nama cookie,
 * semua pengguna akan terlihat belum masuk, jadi periksa ulang saat memperbarui @neondatabase/auth.
 */
export const SESSION_COOKIE_PREFIX = "__Secure-neon-auth.";

const SESSION_COOKIE_NAMES = ["session_token", "local.session_data"].map((name) => SESSION_COOKIE_PREFIX + name);

/**
 * Apakah ada cookie sesi Neon Auth. Hanya untuk memutuskan perlu bertanya ke Neon Auth atau tidak;
 * cookie palsu tetap ditolak oleh pemeriksaan sesi yang sebenarnya.
 */
export function hasSessionCookie(cookieNames: Iterable<string>): boolean {
  for (const name of cookieNames) {
    if (SESSION_COOKIE_NAMES.includes(name)) return true;
  }
  return false;
}
