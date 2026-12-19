import { z } from "zod";
import { parseBody, userRoute } from "@/lib/api/route";
import { jsonError } from "@/lib/api/server";
import { getAccount, saveLocale } from "@/lib/account/bootstrap";
import { getLocale } from "@/lib/i18n/server";
import { LOCALE_COOKIE, LOCALE_MAX_AGE, LOCALES, readLocale, type Locale } from "@/lib/i18n/locales";

const bodySchema = z.object({ locale: z.enum(LOCALES).optional() });

function withLocaleCookie(locale: Locale): Response {
  const response = Response.json({ locale });
  response.headers.append(
    "set-cookie",
    `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_MAX_AGE}; SameSite=Lax; Secure`,
  );
  return response;
}

/**
 * Bahasa antarmuka akun (docs/PLAN.md bagian 22). Dengan `locale`: menyimpan pilihan di profil dan di cookie perangkat
 * ini. Tanpa `locale` (dipanggil setelah masuk): menyamakan cookie perangkat ini dengan pilihan di profil, atau
 * menyimpan bahasa perangkat ke profil bila akun belum pernah memilih.
 */
export const POST = userRoute(async ({ request, user, db }) => {
  const parsed = await parseBody(request, bodySchema, {});
  if (!parsed.success) return jsonError(400, "Bahasa tidak dikenal.");
  await getAccount(db, user);
  const device = await getLocale();
  const saved = await saveLocale(db, user.id, parsed.data.locale, device);
  return withLocaleCookie(readLocale(saved) ?? parsed.data.locale ?? device);
});
