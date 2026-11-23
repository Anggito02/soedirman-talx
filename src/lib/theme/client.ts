"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { effectiveTheme, THEME_COOKIE, THEME_MAX_AGE, themeClass, type StoredTheme, type Theme } from "./theme";

export const THEME_EVENT = "tema-berubah";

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

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeDevice(onChange: () => void): () => void {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * Tema yang sedang tampil: pilihan pengguna, atau mode perangkat bila belum memilih. Saat dirender di server, mode
 * perangkat belum diketahui dan dianggap terang; tampilan halaman sendiri sudah benar lewat CSS.
 */
export function useTheme(stored: StoredTheme): Theme {
  const deviceDark = useSyncExternalStore(
    subscribeDevice,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false,
  );
  const [chosen, setChosen] = useState<StoredTheme>(stored);
  useEffect(() => {
    const sync = (event: Event) => setChosen((event as CustomEvent<Theme>).detail);
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);
  return effectiveTheme(chosen, deviceDark);
}
