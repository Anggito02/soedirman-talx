/**
 * Tujuan setelah masuk atau mendaftar, dari parameter `next`. Hanya undangan Collective Brain yang diizinkan,
 * supaya parameter ini tidak bisa dipakai untuk mengalihkan ke situs lain atau halaman sembarang.
 */
export function safeNextPath(value: string | string[] | undefined): string | null {
  const text = Array.isArray(value) ? value[0] : value;
  return text && /^\/undangan\/[A-Za-z0-9_-]{43}$/.test(text) ? text : null;
}
