"use client";

import { Check, Moon, Sun } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { applyTheme, useTheme } from "@/lib/theme/client";
import { THEME_LABEL, THEME_NOTE, THEMES, type StoredTheme } from "@/lib/theme/theme";

const ICON = { terang: Sun, gelap: Moon } as const;

/** Pilihan tema di halaman Pengaturan: Terang atau Gelap. Berlaku langsung dan hanya untuk perangkat ini. */
export function ThemeSettings({ initial }: { initial: StoredTheme }) {
  const t = useT();
  const theme = useTheme(initial);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">{t("Tema")}</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {THEMES.map((option) => {
          const Icon = ICON[option];
          return (
            <label
              key={option}
              className="group flex cursor-pointer flex-col gap-1 rounded-xl border border-border bg-background px-4 py-3 transition-colors hover:border-nila/50 has-[:checked]:border-nila has-[:checked]:bg-secondary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kunyit"
            >
              <input
                type="radio"
                name="tema"
                value={option}
                checked={theme === option}
                onChange={() => applyTheme(option)}
                className="sr-only"
              />
              <span className="flex items-center justify-between gap-2 font-bold text-nila-pekat">
                <span className="flex items-center gap-2">
                  <Icon className="size-4" aria-hidden="true" />
                  {t(THEME_LABEL[option])}
                </span>
                <Check className="size-4 text-nila opacity-0 group-has-[:checked]:opacity-100" aria-hidden="true" />
              </span>
              <span className="text-sm text-muted-foreground">{t(THEME_NOTE[option])}</span>
            </label>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground">
        {t("Disimpan di perangkat ini saja, jadi HP dan laptop bisa berbeda. Sebelum memilih, tampilan mengikuti mode perangkat.")}
      </p>
    </fieldset>
  );
}
