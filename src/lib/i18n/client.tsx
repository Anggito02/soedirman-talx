"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, translator, type Locale, type Translate } from "./locales";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** Dipasang sekali di layout akar dengan bahasa yang dipilih server. */
export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** Penerjemah untuk komponen klien: `const t = useT();` lalu `t("Teks Indonesia")`. */
export function useT(): Translate {
  const locale = useLocale();
  return useMemo(() => translator(locale), [locale]);
}
