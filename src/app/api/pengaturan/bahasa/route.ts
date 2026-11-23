import { eq } from "drizzle-orm";
import { z } from "zod";
import { getAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";
import { getLocale } from "@/lib/i18n/server";
import { LOCALE_COOKIE, LOCALE_MAX_AGE, LOCALES, readLocale, type Locale } from "@/lib/i18n/locales";
import { databaseUrl, jsonError, requireUser } from "@/lib/recordings/server";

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
export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return jsonError(400, "Bahasa tidak dikenal.");
  const db = databaseUrl();
  await getAccount(db, user);
  const saved = await withUser(db, user.id, async (tx) => {
    const [row] = await tx.select({ locale: profiles.locale }).from(profiles).where(eq(profiles.id, user.id));
    const current = readLocale(row?.locale);
    const target = parsed.data.locale ?? current ?? (await getLocale());
    if (target !== current) await tx.update(profiles).set({ locale: target }).where(eq(profiles.id, user.id));
    return target;
  });
  return withLocaleCookie(saved);
}
