"use client";

import { useEffect } from "react";
import { cancelNavigationProgress } from "@/components/nav/navigation-progress";

export const LEAVE_MESSAGE =
  "Perekaman sedang berjalan. Kalau kamu pindah halaman sekarang, rekaman berhenti. Bagian yang sudah terekam tetap tersimpan di perangkat ini dan bisa di-upload dari halaman Rekam. Tetap pindah?";

/** Tautan yang akan memuat halaman lain di situs ini (bukan tab baru, unduhan, atau lompat ke bagian yang sama). */
function leavesPage(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!anchor || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return false;
  const url = new URL(anchor.href, window.location.href);
  // Tautan ke situs lain ditangani peringatan bawaan browser saat halaman benar-benar ditinggalkan.
  if (url.origin !== window.location.origin) return false;
  return url.pathname + url.search !== window.location.pathname + window.location.search;
}

/**
 * Selama `active`, pengguna ditanya dulu sebelum meninggalkan halaman: menutup atau memuat ulang tab
 * (peringatan bawaan browser) dan menekan tautan menu di dalam aplikasi (pertanyaan konfirmasi).
 * Tombol kembali browser tidak dijaga, karena itu harus menambah entri riwayat yang bentrok dengan router.
 */
export function useLeaveGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Sebagian browser hanya menampilkan peringatan bila returnValue diisi.
      event.returnValue = "";
    };
    // Fase tangkap di document berjalan sebelum penangan klik milik router, jadi navigasi masih bisa dibatalkan.
    const confirmLeave = (event: MouseEvent) => {
      if (!leavesPage(event)) return;
      if (!window.confirm(LEAVE_MESSAGE)) {
        event.preventDefault();
        event.stopPropagation();
        // Bilah kemajuan bisa sudah mulai dari klik yang sama (listener-nya terpasang lebih dulu), jadi dihentikan lagi.
        cancelNavigationProgress();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", confirmLeave, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", confirmLeave, true);
    };
  }, [active]);
}
