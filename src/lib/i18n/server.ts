import { cookies, headers } from "next/headers";
import { cache } from "react";
import { fromAcceptLanguage, LOCALE_COOKIE, readLocale, translator, type Locale, type Translate } from "./locales";

/** Bahasa permintaan ini: pilihan tersimpan (cookie), atau bahasa browser. Dihitung sekali per permintaan. */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = readLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return chosen ?? fromAcceptLanguage((await headers()).get("accept-language"));
});

/** Penerjemah untuk komponen server: `const t = await getT();` lalu `t("Teks Indonesia")`. */
export async function getT(): Promise<Translate> {
  return translator(await getLocale());
}
