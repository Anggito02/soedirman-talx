import type { ReactNode } from "react";
import { AppHeader } from "@/components/app/app-header";
import { requirePageUser } from "@/lib/auth/page";

/**
 * Kerangka semua halaman yang butuh login. Header ada di sini, bukan di tiap halaman, supaya
 * tetap utuh saat pindah menu dan hanya isi halaman yang berganti jadi kerangka pemuatan.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user } = await requirePageUser();
  return (
    <div className="min-h-screen">
      <AppHeader name={user.name} email={user.email} />
      {children}
    </div>
  );
}
