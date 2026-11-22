/**
 * Galat "cookie hanya boleh diubah di Server Action atau Route Handler" (Next dan vinext). Dikenali dari nama kelasnya
 * atau awal pesannya, supaya tetap terdeteksi walau nama kelas berubah saat bundel diperkecil.
 */
export function isReadonlyCookieError(cause: unknown): boolean {
  return (
    cause instanceof Error &&
    (cause.constructor.name === "ReadonlyRequestCookiesError" || cause.message.startsWith("Cookies can only be modified"))
  );
}
