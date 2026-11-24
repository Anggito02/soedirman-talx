"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import { LOCALE_COOKIE, LOCALE_LABEL, LOCALE_MAX_AGE, LOCALE_SHORT, LOCALES, type Locale } from "@/lib/i18n/locales";
import { secureAttr } from "@/lib/theme/client";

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

/** Tombol singkat ID/EN di header atau halaman masuk. */
export function LanguageToggle({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const locale = useLocale();
  const t = useT();
  const [pending, setPending] = useState(false);
  const next: Locale = locale === "id" ? "en" : "id";
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        if (await chooseLocale(next, signedIn)) router.refresh();
        setPending(false);
      }}
      title={t("Bahasa: {bahasa}", { bahasa: LOCALE_LABEL[locale] })}
      aria-label={t("Bahasa: {bahasa}. Ganti ke {lain}", { bahasa: LOCALE_LABEL[locale], lain: LOCALE_LABEL[next] })}
      className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-nila-pekat disabled:opacity-60"
    >
      <Languages className="size-4" aria-hidden="true" />
      {LOCALE_SHORT[locale]}
    </button>
  );
}

/** Pilihan bahasa di halaman Pengaturan. */
export function LanguageSettings() {
  const router = useRouter();
  const locale = useLocale();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">{t("Bahasa")}</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {LOCALES.map((l) => (
          <label
            key={l}
            className="flex cursor-pointer flex-col gap-1 rounded-xl border border-border bg-background px-4 py-3 transition-colors hover:border-nila/50 has-[:checked]:border-nila has-[:checked]:bg-secondary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kunyit"
          >
            <input
              type="radio"
              name="bahasa"
              value={l}
              checked={locale === l}
              onChange={async () => {
                setError(null);
                if (await chooseLocale(l, true)) router.refresh();
                else setError(t("Bahasa gagal disimpan. Coba lagi."));
              }}
              className="sr-only"
            />
            <span className="font-bold text-nila-pekat">{LOCALE_LABEL[l]}</span>
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {t("Disimpan di akunmu, jadi ikut ke perangkat lain. Summary, peta, dan transkrip tetap berbahasa Indonesia.")}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
