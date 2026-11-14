import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Plus_Jakarta_Sans } from "next/font/google";
import { cn } from "@/lib/utils";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Record to Summary",
  description: "Rekam sesi, dapatkan ringkasan dan peta pengetahuannya.",
};

export const viewport: Viewport = { themeColor: "#1e2a5e" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={cn("font-sans", jakarta.variable)}>
      <body>{children}</body>
    </html>
  );
}
