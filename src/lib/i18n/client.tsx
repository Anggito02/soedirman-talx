"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, translator, type Locale, type Messages, type Translate } from "./locales";

const LocaleContext = createContext<{ locale: Locale; messages: Messages }>({ locale: DEFAULT_LOCALE, messages: null });

/** Dipasang sekali di layout akar dengan bahasa yang dipilih server dan kamusnya (`null` untuk bahasa Indonesia). */
export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: ReactNode }) {
  const value = useMemo(() => ({ locale, messages }), [locale, messages]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext).locale;
}

/** Penerjemah untuk komponen klien: `const t = useT();` lalu `t("Teks Indonesia")`. */
export function useT(): Translate {
  const { locale, messages } = useContext(LocaleContext);
  return useMemo(() => translator(locale, messages), [locale, messages]);
}
