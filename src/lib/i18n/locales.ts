import { EN } from "./en";

/**
 * Bahasa antarmuka (docs/PLAN.md bagian 22). Teks bahasa Indonesia di kode adalah kuncinya sendiri (gaya gettext); kamus
 * Inggris memetakannya. Bila terjemahan belum ada, teks Indonesia yang tampil, jadi tidak pernah kosong.
 */

export const LOCALES = ["id", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_COOKIE = "bahasa";
/** Satu tahun. */
export const LOCALE_MAX_AGE = 60 * 60 * 24 * 365;
export const DEFAULT_LOCALE: Locale = "id";

export const LOCALE_LABEL: Record<Locale, string> = { id: "Bahasa Indonesia", en: "English" };
export const LOCALE_SHORT: Record<Locale, string> = { id: "ID", en: "EN" };
/** Untuk Intl (tanggal dan angka). */
export const INTL_LOCALE: Record<Locale, string> = { id: "id-ID", en: "en-US" };

export function readLocale(value: string | undefined | null): Locale | null {
  return LOCALES.includes(value as Locale) ? (value as Locale) : null;
}

/** Bahasa pertama yang didukung dari header `Accept-Language` (menurut bobot q); selain itu bahasa Indonesia. */
export function fromAcceptLanguage(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().toLowerCase().split(";");
      const q = Number(params.find((p) => p.trim().startsWith("q="))?.trim().slice(2) ?? "1");
      return { lang: tag.split("-")[0], q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((x) => x.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return ranked.map((x) => readLocale(x.lang)).find((l): l is Locale => l !== null) ?? DEFAULT_LOCALE;
}

export type Vars = Record<string, string | number>;
/** Penerjemah; `locale` ikut dibawa supaya fungsi pembantu (tanggal, durasi) memformat sesuai bahasa. */
export type Translate = ((text: string, vars?: Vars) => string) & { locale: Locale };

/**
 * Menerjemahkan teks Indonesia ke bahasa tujuan, lalu mengisi `{nama}` dengan nilai `vars`. Bahasa Inggris butuh
 * bentuk jamak: `{n:link|links}` menjadi "link" bila `n` bernilai 1, selain itu "links".
 */
export function translate(locale: Locale, text: string, vars?: Vars): string {
  const base = locale === "en" ? (EN[text] ?? text) : text;
  if (!vars) return base;
  return base.replace(/\{(\w+)(?::([^|}]*)\|([^}]*))?\}/g, (match, key: string, one?: string, other?: string) => {
    if (!(key in vars)) return match;
    if (one === undefined) return String(vars[key]);
    return Number(vars[key]) === 1 ? one : (other ?? one);
  });
}

export function translator(locale: Locale): Translate {
  return Object.assign((text: string, vars?: Vars) => translate(locale, text, vars), { locale });
}

/** Penerjemah bawaan (bahasa Indonesia) untuk fungsi pembantu yang dipanggil tanpa `t`. */
export const ID_T: Translate = translator(DEFAULT_LOCALE);
