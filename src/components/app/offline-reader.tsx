"use client";

import { WifiOff } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/client";

/**
 * Membaca tanpa internet (docs/PLAN.md bagian 25, bagian 4), di kerangka halaman login:
 * - mendaftarkan service worker `/sw.js`;
 * - melapor halaman yang sedang dibuka beserta kunci akunnya, supaya service worker menyimpannya di cache akun itu;
 * - selama offline, menampilkan bilah keterangan dan membuat klik tautan internal menjadi navigasi penuh, supaya
 *   dilayani service worker dari simpanan, bukan lewat permintaan data React yang pasti gagal.
 */
export function OfflineReader({ accountKey }: { accountKey: string }) {
  const t = useT();
  const pathname = usePathname();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Tanpa service worker aplikasi tetap jalan; hanya membaca offline yang tidak tersedia.
    });
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !navigator.onLine) return;
    let cancelled = false;
    // Dilaporkan sesudah halaman tampil; service worker memeriksa sendiri halaman mana yang boleh disimpan.
    void navigator.serviceWorker.ready.then((registration) => {
      if (cancelled) return;
      // `hemat`: mode hemat data, supaya service worker tidak mengambil ulang halaman di latar belakang.
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      registration.active?.postMessage({ type: "halaman", akun: accountKey, url: window.location.href, hemat: connection?.saveData === true });
    });
    return () => {
      cancelled = true;
    };
  }, [accountKey, pathname]);

  useEffect(() => {
    if (online) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href);
      if (url.origin !== window.location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      window.location.assign(url.href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [online]);

  if (online) return null;
  return (
    <p
      role="status"
      className="sticky top-0 z-40 flex items-center justify-center gap-2 border-b border-kunyit/50 bg-accent px-4 py-2 text-center text-sm text-accent-foreground"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      {t("Kamu sedang offline. Summary dan transkrip yang pernah dibuka tetap bisa dibaca; merekam dan fitur AI butuh internet.")}
    </p>
  );
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}
