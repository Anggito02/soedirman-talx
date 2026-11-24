"use client";

import { Moon, Sun } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { applyTheme, useTheme } from "@/lib/theme/client";
import { otherTheme, THEME_LABEL, type StoredTheme } from "@/lib/theme/theme";

/** Tombol cepat tema di header: berganti Terang ↔ Gelap. Pilihan disimpan per perangkat. */
export function ThemeToggle({ initial }: { initial: StoredTheme }) {
  const t = useT();
  const theme = useTheme(initial);
  const next = otherTheme(theme);
  const Icon = theme === "gelap" ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={() => applyTheme(next)}
      title={t("Tema: {tema}", { tema: t(THEME_LABEL[theme]) })}
      aria-label={t("Tema: {tema}. Ganti ke {lain}", { tema: t(THEME_LABEL[theme]), lain: t(THEME_LABEL[next]) })}
      className="tap inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}
