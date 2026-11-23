"use client";

import { THEME_COOKIE, THEME_MAX_AGE, themeClass, type Theme } from "./theme";

/** Menyimpan pilihan tema di perangkat ini dan langsung menerapkannya tanpa memuat ulang halaman. */
export function applyTheme(theme: Theme): void {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_MAX_AGE}; samesite=lax`;
  const root = document.documentElement;
  root.classList.remove("dark", "tema-perangkat");
  const cls = themeClass(theme);
  if (cls) root.classList.add(cls);
  // Tombol tema di header dan pilihan di halaman Pengaturan saling menyesuaikan.
  window.dispatchEvent(new CustomEvent<Theme>(THEME_EVENT, { detail: theme }));
}

export const THEME_EVENT = "tema-berubah";
