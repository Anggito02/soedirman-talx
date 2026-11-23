/**
 * Mode terang/gelap (docs/PLAN.md bagian 22). Pilihan disimpan per perangkat di cookie, dibaca server sebelum halaman
 * digambar sehingga tidak ada kedipan. "perangkat" mengikuti `prefers-color-scheme` lewat CSS, tanpa JavaScript.
 */

export const THEMES = ["perangkat", "terang", "gelap"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = "tema";
/** Satu tahun. */
export const THEME_MAX_AGE = 60 * 60 * 24 * 365;

export function readTheme(value: string | undefined | null): Theme {
  return THEMES.includes(value as Theme) ? (value as Theme) : "perangkat";
}

/** Kelas untuk <html>: `dark` (gelap), tanpa kelas (terang), atau `tema-perangkat` (ikuti perangkat). */
export function themeClass(theme: Theme): string {
  return theme === "gelap" ? "dark" : theme === "terang" ? "" : "tema-perangkat";
}

export const THEME_LABEL: Record<Theme, string> = {
  perangkat: "Ikuti perangkat",
  terang: "Terang",
  gelap: "Gelap",
};

export const THEME_NOTE: Record<Theme, string> = {
  perangkat: "Berubah otomatis mengikuti pengaturan HP atau laptop.",
  terang: "Selalu terang.",
  gelap: "Selalu gelap.",
};

/** Urutan tombol cepat di header. */
export function nextTheme(theme: Theme): Theme {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
}
