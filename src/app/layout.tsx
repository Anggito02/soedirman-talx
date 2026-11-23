import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Plus_Jakarta_Sans } from "next/font/google";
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
    { media: "(prefers-color-scheme: dark)", color: "#0d1222" },
  ],
};

/** Tema dibaca dari cookie di server, jadi kelas <html> sudah benar sejak HTML pertama (tanpa kedipan). */
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="id" className={cn("font-sans", jakarta.variable, themeClass(theme))}>
      <body>{children}</body>
    </html>
  );
}
