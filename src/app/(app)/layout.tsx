import type { ReactNode } from "react";
import { AppHeader } from "@/components/app/app-header";
import { OfflineReader } from "@/components/app/offline-reader";
import { offlineAccountKey } from "@/lib/pwa/offline";
import { cookies } from "next/headers";
import { requirePageUser } from "@/lib/auth/page";
import { readTheme, THEME_COOKIE } from "@/lib/theme/theme";

/**
 * Kerangka semua halaman yang butuh login. Header ada di sini, bukan di tiap halaman, supaya
 * tetap utuh saat pindah menu dan hanya isi halaman yang berganti jadi kerangka pemuatan.
 *
 * Penanda `data-akun-baca` dibaca service worker sebelum menyimpan halaman untuk dibaca offline, supaya halaman hanya
 * masuk cache akun pemiliknya (docs/PLAN.md bagian 25, bagian 4).
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user } = await requirePageUser();
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  const accountKey = await offlineAccountKey(user.id);
  return (
    <div className="min-h-screen" data-akun-baca={accountKey}>
      <OfflineReader accountKey={accountKey} />
      <AppHeader name={user.name} email={user.email} theme={theme} />
      {children}
    </div>
  );
}
