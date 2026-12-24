import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Suspense } from "react";
import { InstallPromptListener } from "@/components/app/install-app";
import { NavigationProgress } from "@/components/nav/navigation-progress";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale, messagesFor } from "@/lib/i18n/server";
import { readTheme, THEME_COOKIE, themeClass } from "@/lib/theme/theme";
import { cn } from "@/lib/utils";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Soedirman-Talx",
  description: "Rekam sesi, dapatkan ringkasan dan peta pengetahuannya.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1e2a5e" },
    { media: "(prefers-color-scheme: dark)", color: "#111318" },
  ],
};

/** Tema dan bahasa dibaca di server, jadi kelas dan bahasa <html> sudah benar sejak HTML pertama (tanpa kedipan). */
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  const locale = await getLocale();
  return (
    <html lang={locale} className={cn("font-sans", jakarta.variable, themeClass(theme))}>
      {/*
        Tag pemasangan ke layar utama (docs/PLAN.md bagian 25) ditulis langsung di <head>. Metadata Next di vinext
        di-stream ke <body>, padahal Chrome hanya membaca manifest dari <head>; tanpa ini aplikasi tidak bisa dipasang.
      */}
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-icon.png" sizes="180x180" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Soedirman-Talx" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
      </head>
      <body>
        <I18nProvider locale={locale} messages={messagesFor(locale)}>
          {children}
        </I18nProvider>
        {/* Bilah kemajuan setiap pindah halaman (docs/PLAN.md bagian 42); Suspense karena membaca query alamat. */}
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <InstallPromptListener />
      </body>
    </html>
  );
}
