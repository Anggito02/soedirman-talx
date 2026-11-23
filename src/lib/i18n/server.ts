import { cookies, headers } from "next/headers";
import { cache } from "react";
import { EN } from "./en";
import { fromAcceptLanguage, LOCALE_COOKIE, readLocale, translator, type Locale, type Messages, type Translate } from "./locales";

/** Bahasa permintaan ini: pilihan tersimpan (cookie), atau bahasa browser. Dihitung sekali per permintaan. */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = readLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return chosen ?? fromAcceptLanguage((await headers()).get("accept-language"));
});

/** Kamus untuk bahasa itu; bahasa Indonesia tidak butuh kamus. */
export function messagesFor(locale: Locale): Messages {
  return locale === "en" ? EN : null;
}

/** Penerjemah untuk komponen server: `const t = await getT();` lalu `t("Teks Indonesia")`. */
export async function getT(): Promise<Translate> {
  const locale = await getLocale();
  return translator(locale, messagesFor(locale));
}
