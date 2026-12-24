/**
 * Tujuan setelah masuk atau mendaftar, dari parameter `next`. Hanya undangan Collective Brain dan halaman persetujuan
 * OAuth (docs/PLAN.md bagian 41.2) yang diizinkan, supaya parameter ini tidak bisa dipakai untuk mengalihkan ke situs
 * lain atau halaman sembarang.
 */
export function safeNextPath(value: string | string[] | undefined): string | null {
  const text = Array.isArray(value) ? value[0] : value;
  if (!text) return null;
  if (/^\/undangan\/[A-Za-z0-9_-]{43}$/.test(text)) return text;
  return /^\/oauth\/authorize\?[A-Za-z0-9\-._~%=&+*]{1,4000}$/.test(text) ? text : null;
}

/**
 * Jalur di situs ini untuk kembali setelah sesi diperbarui: harus diawali satu garis miring (bukan `//`, yang berarti
 * situs lain) dan hanya memuat huruf alamat biasa. Selain itu kembali ke beranda.
 */
export function safeLocalPath(value: string | null | undefined): string {
  // `+`, `:`, dan `*` sah di query (mis. `scope=recordings%3Aread+recordings%3Awrite` di halaman persetujuan OAuth).
  return value && /^\/(?![/\\])[A-Za-z0-9\-._~/%?=&+:*]*$/.test(value) ? value : "/beranda";
}
