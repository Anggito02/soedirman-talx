import type { ReactNode } from "react";
import { AppHeader } from "@/components/app/app-header";
import { cookies } from "next/headers";
import { requirePageUser } from "@/lib/auth/page";
import { readTheme, THEME_COOKIE } from "@/lib/theme/theme";

/**
 * Kerangka semua halaman yang butuh login. Header ada di sini, bukan di tiap halaman, supaya
 * tetap utuh saat pindah menu dan hanya isi halaman yang berganti jadi kerangka pemuatan.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user } = await requirePageUser();
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div className="min-h-screen">
      <AppHeader name={user.name} email={user.email} theme={theme} />
      {children}
    </div>
  );
}
