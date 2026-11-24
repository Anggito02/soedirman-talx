import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Plus_Jakarta_Sans } from "next/font/google";
import { InstallPromptListener } from "@/components/app/install-app";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale, messagesFor } from "@/lib/i18n/server";
import { readTheme, THEME_COOKIE, themeClass } from "@/lib/theme/theme";
import { cn } from "@/lib/utils";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Soedirman-Talx",
  description: "Rekam sesi, dapatkan ringkasan dan peta pengetahuannya.",
  // Dipasang ke layar utama iPhone: terbuka tanpa bilah Safari (docs/PLAN.md bagian 25). Ikonnya src/app/apple-icon.png.
  appleWebApp: { capable: true, title: "Soedirman-Talx", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1e2a5e" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1222" },
  ],
};

/** Tema dan bahasa dibaca di server, jadi kelas dan bahasa <html> sudah benar sejak HTML pertama (tanpa kedipan). */
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  const locale = await getLocale();
  return (
    <html lang={locale} className={cn("font-sans", jakarta.variable, themeClass(theme))}>
      <body>
        <I18nProvider locale={locale} messages={messagesFor(locale)}>
          {children}
        </I18nProvider>
        <InstallPromptListener />
      </body>
    </html>
  );
}
