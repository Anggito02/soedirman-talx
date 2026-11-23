"use client";

import { Moon, Sun } from "lucide-react";
import { applyTheme, useTheme } from "@/lib/theme/client";
import { otherTheme, THEME_LABEL, type StoredTheme } from "@/lib/theme/theme";

/** Tombol cepat tema di header: berganti Terang ↔ Gelap. Pilihan disimpan per perangkat. */
export function ThemeToggle({ initial }: { initial: StoredTheme }) {
  const theme = useTheme(initial);
  const next = otherTheme(theme);
  const Icon = theme === "gelap" ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={() => applyTheme(next)}
      title={`Tema: ${THEME_LABEL[theme]}`}
      aria-label={`Tema: ${THEME_LABEL[theme]}. Ganti ke ${THEME_LABEL[next]}`}
      className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}
