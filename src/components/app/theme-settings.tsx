"use client";

import { Check, Moon, Sun } from "lucide-react";
import { applyTheme, useTheme } from "@/lib/theme/client";
import { THEME_LABEL, THEME_NOTE, THEMES, type StoredTheme } from "@/lib/theme/theme";

const ICON = { terang: Sun, gelap: Moon } as const;

/** Pilihan tema di halaman Pengaturan: Terang atau Gelap. Berlaku langsung dan hanya untuk perangkat ini. */
export function ThemeSettings({ initial }: { initial: StoredTheme }) {
  const theme = useTheme(initial);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">Tema</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {THEMES.map((t) => {
          const Icon = ICON[t];
          return (
            <label
              key={t}
              className="group flex cursor-pointer flex-col gap-1 rounded-xl border border-border bg-background px-4 py-3 transition-colors hover:border-nila/50 has-[:checked]:border-nila has-[:checked]:bg-secondary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kunyit"
            >
              <input
                type="radio"
                name="tema"
                value={t}
                checked={theme === t}
                onChange={() => applyTheme(t)}
                className="sr-only"
              />
              <span className="flex items-center justify-between gap-2 font-bold text-nila-pekat">
                <span className="flex items-center gap-2">
                  <Icon className="size-4" aria-hidden="true" />
                  {THEME_LABEL[t]}
                </span>
                <Check className="size-4 text-nila opacity-0 group-has-[:checked]:opacity-100" aria-hidden="true" />
              </span>
              <span className="text-sm text-muted-foreground">{THEME_NOTE[t]}</span>
            </label>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground">
        Disimpan di perangkat ini saja, jadi HP dan laptop bisa berbeda. Sebelum memilih, tampilan mengikuti mode perangkat.
      </p>
    </fieldset>
  );
}
