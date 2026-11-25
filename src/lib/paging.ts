/**
 * Nomor halaman dan pencarian judul di daftar (docs/PLAN.md bagian 32). Posisi disimpan di alamat: `?q=` untuk kata
 * yang dicari dan `?halaman=` untuk nomor halaman, supaya tombol kembali di browser membawa ke posisi yang sama.
 */

export const RECORDINGS_PER_PAGE = 20;
export const BRAINS_PER_PAGE = 10;
/** Kata pencarian dipotong sepanjang ini supaya kueri tetap ringan. */
export const MAX_QUERY_LENGTH = 100;
const MAX_PAGE = 10_000;

type Param = string | string[] | undefined;

/** Nomor halaman dari alamat; selain bilangan bulat 1–10.000 dianggap halaman 1. */
export function pageParam(value: Param): number {
  const text = typeof value === "string" ? value : undefined;
  if (!text || !/^\d{1,5}$/.test(text)) return 1;
  const page = Number(text);
  return page >= 1 && page <= MAX_PAGE ? page : 1;
}

/** Kata pencarian dari alamat, dirapikan; `null` bila kosong. */
export function queryParam(value: Param): string | null {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH) : "";
  return text === "" ? null : text;
}

/** Pola `ilike` yang mencari kata di bagian mana pun; `%`, `_`, dan `\` dari pengguna dibaca apa adanya. */
export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function pageCount(total: number, perPage: number): number {
  return Math.max(1, Math.ceil(total / perPage));
}

export function offsetOf(page: number, perPage: number): number {
  return (page - 1) * perPage;
}

/**
 * Alamat dengan parameter yang diubah; nilai `undefined`, `null`, atau halaman 1 dihapus supaya alamat tetap pendek.
 * Parameter lain dipertahankan (mis. posisi daftar brain saat berpindah halaman daftar rekaman).
 */
export function hrefWith(
  path: string,
  current: Record<string, string | string[] | undefined>,
  changes: Record<string, string | number | null | undefined>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(current)) if (typeof value === "string") params.set(key, value);
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined || value === null || value === "" || value === 1) params.delete(key);
    else params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

/** Satu halaman hasil beserta jumlah seluruhnya. */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
}
