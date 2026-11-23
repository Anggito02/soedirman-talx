"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { applyTheme, THEME_EVENT } from "@/lib/theme/client";
import { nextTheme, THEME_LABEL, type Theme } from "@/lib/theme/theme";

const ICON = { perangkat: Monitor, terang: Sun, gelap: Moon } as const;

/** Tombol cepat tema di header: Ikuti perangkat → Terang → Gelap. Pilihan disimpan per perangkat. */
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState(initial);
  useEffect(() => {
    const sync = (event: Event) => setTheme((event as CustomEvent<Theme>).detail);
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);
  const Icon = ICON[theme];
  const next = nextTheme(theme);
  return (
    <button
      type="button"
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
      title={`Tema: ${THEME_LABEL[theme]}`}
      aria-label={`Tema: ${THEME_LABEL[theme]}. Ganti ke ${THEME_LABEL[next]}`}
      className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}
