/**
 * Penyusun kueri pencarian di dalam brain (docs/PLAN.md bagian 14, Fase 3 potongan ketiga). Masukan pengguna diubah
 * menjadi `tsquery` Postgres yang hanya berisi huruf dan angka, sehingga tidak ada operator yang bisa disisipkan.
 */

export const MAX_TERMS = 8;
/** Kata 1–2 huruf dilewati: awalan sependek itu cocok dengan hampir semua kata dan memperberat kueri. */
export const MIN_TERM = 3;
/**
 * Penanda kata cocok di potongan kalimat; dipecah tampilan menjadi sorotan. Diawali U+2063 (pemisah tak terlihat), yang
 * hampir tidak pernah muncul di transkrip. Ditulis sebagai escape supaya terlihat di kode.
 */
export const HIT_START = "\u2063[[";
export const HIT_END = "]]\u2063";

/** Kata-kata pencarian yang dipakai, huruf kecil, tanpa duplikat. */
export function searchTerms(input: string): string[] {
  const words = input.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((w) => w.length >= MIN_TERM))].slice(0, MAX_TERMS);
}

/** `tsquery` dengan awalan kata ("angg" cocok dengan "anggaran"); semua kata harus muncul. `null` bila tidak ada kata. */
export function toTsQuery(input: string): string | null {
  const terms = searchTerms(input);
  return terms.length === 0 ? null : terms.map((t) => `${t}:*`).join(" & ");
}

/** Memecah potongan kalimat bertanda menjadi bagian biasa dan bagian yang disorot. */
export function splitHighlights(snippet: string): Array<{ text: string; hit: boolean }> {
  const parts: Array<{ text: string; hit: boolean }> = [];
  let rest = snippet;
  while (rest.length > 0) {
    const start = rest.indexOf(HIT_START);
    if (start === -1) {
      parts.push({ text: rest, hit: false });
      break;
    }
    if (start > 0) parts.push({ text: rest.slice(0, start), hit: false });
    const end = rest.indexOf(HIT_END, start + HIT_START.length);
    if (end === -1) {
      parts.push({ text: rest.slice(start + HIT_START.length), hit: true });
      break;
    }
    parts.push({ text: rest.slice(start + HIT_START.length, end), hit: true });
    rest = rest.slice(end + HIT_END.length);
  }
  return parts.filter((p) => p.text.length > 0);
}
