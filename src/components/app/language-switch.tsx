"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Spinner } from "@/components/ui/spinner";
import { useLocale, useT } from "@/lib/i18n/client";
import { LOCALE_COOKIE, LOCALE_LABEL, LOCALE_MAX_AGE, LOCALE_SHORT, LOCALES, type Locale } from "@/lib/i18n/locales";
import { secureAttr } from "@/lib/theme/client";
import { cn } from "@/lib/utils";

/**
 * Mengganti bahasa antarmuka. Bila masuk, pilihan disimpan di akun (ikut ke perangkat lain); bila belum, hanya di
 * perangkat ini. Halaman lalu digambar ulang server dalam bahasa baru.
 */
export async function chooseLocale(locale: Locale, signedIn: boolean): Promise<boolean> {
  if (signedIn) {
    const response = await fetch("/api/pengaturan/bahasa", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locale }),
    }).catch(() => null);
    return Boolean(response?.ok);
  }
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_MAX_AGE}; samesite=lax${secureAttr()}`;
  return true;
}

/**
 * Mengganti bahasa lalu menggambar ulang halaman. `switching` berisi bahasa tujuan sejak diklik sampai halaman selesai
 * digambar ulang dalam bahasa baru: pembaruan di dalam transisi baru tampil bersama hasil `router.refresh()`.
 */
function useLocaleSwitch(signedIn: boolean) {
  const router = useRouter();
  const [switching, setSwitching] = useState<Locale | null>(null);
  const [, startTransition] = useTransition();
  async function switchTo(target: Locale): Promise<boolean> {
    setSwitching(target);
    const saved = await chooseLocale(target, signedIn);
    if (!saved) {
      setSwitching(null);
      return false;
    }
    startTransition(() => {
      router.refresh();
      setSwitching(null);
    });
    return true;
  }
  return { switching, switchTo };
}

/** Tombol singkat ID/EN di header atau halaman masuk. */
export function LanguageToggle({ signedIn }: { signedIn: boolean }) {
  const locale = useLocale();
  const t = useT();
  const { switching, switchTo } = useLocaleSwitch(signedIn);
  const next: Locale = locale === "id" ? "en" : "id";
  return (
    <button
      type="button"
      disabled={switching !== null}
      aria-busy={switching !== null}
      onClick={() => void switchTo(next)}
      title={t("Bahasa: {bahasa}", { bahasa: LOCALE_LABEL[locale] })}
      aria-label={t("Bahasa: {bahasa}. Ganti ke {lain}", { bahasa: LOCALE_LABEL[locale], lain: LOCALE_LABEL[next] })}
      className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-nila-pekat disabled:opacity-60"
    >
      {switching ? <Spinner className="size-4" /> : <Languages className="size-4" aria-hidden="true" />}
      {LOCALE_SHORT[switching ?? locale]}
    </button>
  );
}

/** Pilihan bahasa di halaman Pengaturan. */
export function LanguageSettings() {
  const locale = useLocale();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const { switching, switchTo } = useLocaleSwitch(true);
  // Pilihan langsung pindah saat diklik; kartu tujuan menampilkan spinner sampai halaman tampil dalam bahasa baru.
  const selected = switching ?? locale;
  return (
    <fieldset className="flex flex-col gap-3" aria-busy={switching !== null} disabled={switching !== null}>
      <legend className="sr-only">{t("Bahasa")}</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {LOCALES.map((l) => (
          <label
            key={l}
            // Sorotan dihitung dari `selected`, bukan `:has(:checked)`: Chrome tidak selalu memperbarui `:has` saat
            // pilihan berubah bersamaan dengan fieldset menjadi nonaktif.
            className={cn(
              "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kunyit",
              selected === l ? "border-nila bg-secondary" : "border-border bg-background hover:border-nila/50",
              switching !== null && "cursor-wait",
            )}
          >
            <input
              type="radio"
              name="bahasa"
              value={l}
              checked={selected === l}
              onChange={async () => {
                setError(null);
                if (!(await switchTo(l))) setError(t("Bahasa gagal disimpan. Coba lagi."));
              }}
              className="sr-only"
            />
            <span className="font-bold text-nila-pekat">{LOCALE_LABEL[l]}</span>
            {switching === l && <Spinner className="size-4 text-nila" />}
          </label>
        ))}
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {switching
          ? t("Mengganti bahasa ke {bahasa}…", { bahasa: LOCALE_LABEL[switching] })
          : t("Disimpan di akunmu, jadi ikut ke perangkat lain. Summary, peta, dan transkrip tetap berbahasa Indonesia.")}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
