/**
 * Mode terang/gelap (docs/PLAN.md bagian 22). Pengguna memilih Terang atau Gelap; pilihannya disimpan per perangkat di
 * cookie dan dibaca server sebelum halaman digambar, sehingga tidak ada kedipan. Sebelum memilih (kunjungan pertama,
 * tanpa cookie), tampilan mengikuti mode perangkat lewat CSS `prefers-color-scheme`, tanpa JavaScript.
 */

export const THEMES = ["terang", "gelap"] as const;
export type Theme = (typeof THEMES)[number];
/** Tema yang tersimpan; `null` berarti belum pernah memilih (ikut perangkat). */
export type StoredTheme = Theme | null;
export const THEME_COOKIE = "tema";
/** Satu tahun. */
export const THEME_MAX_AGE = 60 * 60 * 24 * 365;

export function readTheme(value: string | undefined | null): StoredTheme {
  return THEMES.includes(value as Theme) ? (value as Theme) : null;
}

/** Kelas untuk <html>: `dark` (gelap), tanpa kelas (terang), atau `tema-perangkat` (belum memilih). */
export function themeClass(theme: StoredTheme): string {
  return theme === "gelap" ? "dark" : theme === "terang" ? "" : "tema-perangkat";
}

/** Tema yang sedang tampil: pilihan pengguna, atau mode perangkat bila belum memilih. */
export function effectiveTheme(theme: StoredTheme, deviceDark: boolean): Theme {
  return theme ?? (deviceDark ? "gelap" : "terang");
}

export const THEME_LABEL: Record<Theme, string> = {
  terang: "Terang",
  gelap: "Gelap",
};

export const THEME_NOTE: Record<Theme, string> = {
  terang: "Latar terang, cocok di siang hari.",
  gelap: "Latar gelap, nyaman di malam hari.",
};

export function otherTheme(theme: Theme): Theme {
  return theme === "gelap" ? "terang" : "gelap";
}
