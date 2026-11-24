"use client";

import { useSyncExternalStore } from "react";
import { effectiveTheme, readTheme, THEME_COOKIE, THEME_MAX_AGE, themeClass, type StoredTheme, type Theme } from "./theme";

export const THEME_EVENT = "tema-berubah";

/** Menyimpan pilihan tema di perangkat ini dan langsung menerapkannya tanpa memuat ulang halaman. */
export function applyTheme(theme: Theme): void {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_MAX_AGE}; samesite=lax${secureAttr()}`;
  const root = document.documentElement;
  root.classList.remove("dark", "tema-perangkat");
  const cls = themeClass(theme);
  if (cls) root.classList.add(cls);
  // Tombol tema di header dan pilihan di halaman Pengaturan saling menyesuaikan.
  window.dispatchEvent(new CustomEvent<Theme>(THEME_EVENT, { detail: theme }));
}

/** Atribut `Secure` di https, sama seperti cookie yang ditulis server; tidak di http://localhost. */
export function secureAttr(): string {
  return window.location.protocol === "https:" ? "; secure" : "";
}

/** Pilihan tema yang tersimpan di cookie perangkat ini; `null` bila belum memilih atau nilainya tidak dikenal. */
function storedTheme(): StoredTheme {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${THEME_COOKIE}=([^;]*)`));
  return readTheme(match?.[1]);
}

function subscribeChoice(onChange: () => void): () => void {
  window.addEventListener(THEME_EVENT, onChange);
  return () => window.removeEventListener(THEME_EVENT, onChange);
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
  // Dibaca langsung dari cookie, jadi tidak basi walau halaman diambil dari cache router setelah tema diganti.
  const chosen = useSyncExternalStore(subscribeChoice, storedTheme, () => stored);
  return effectiveTheme(chosen, deviceDark);
}
