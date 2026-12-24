"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Kejadian untuk memulai bilah dari kode yang berpindah halaman lewat `router.push`. */
const START_EVENT = "stx:navigasi-mulai";
/** Kejadian untuk menghentikan bilah bila perpindahan dibatalkan (mis. pengguna memilih Batal di `useLeaveGuard`). */
const CANCEL_EVENT = "stx:navigasi-batal";

/** Memulai bilah kemajuan sebelum `router.push` atau `window.location.assign` (docs/PLAN.md bagian 42). */
export function startNavigationProgress() {
  window.dispatchEvent(new Event(START_EVENT));
}

/** Menghentikan bilah kemajuan yang sudah mulai, untuk perpindahan yang dibatalkan. */
export function cancelNavigationProgress() {
  window.dispatchEvent(new Event(CANCEL_EVENT));
}

/**
 * Tautan internal yang akan membuka halaman lain di tab ini: bukan tab baru, unduhan, jangkar di halaman sama, atau
 * alamat `/api/` (berkas, bukan halaman, jadi alamatnya tidak berganti dan bilah tidak akan selesai).
 */
function navigatesAway(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const anchor = (event.target as Element | null)?.closest?.("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return false;
  if (anchor.target && anchor.target !== "_self") return false;
  if (anchor.hasAttribute("download")) return false;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return false;
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

/**
 * Bilah kemajuan tipis di atas layar setiap kali pindah halaman (docs/PLAN.md bagian 42), supaya klik selalu terasa
 * ditanggapi walaupun halaman tujuan butuh waktu. Mulai saat tautan internal diklik, selesai saat alamatnya berganti.
 * Tidak diumumkan ke pembaca layar: pengumumannya dari kerangka halaman (`LoadingAnnouncement`).
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const timers = useRef<number[]>([]);

  const clear = () => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  };

  useEffect(() => {
    const start = () => {
      clear();
      setState("loading");
      // Pengaman: bila perpindahan dibatalkan atau gagal, bilah tidak menggantung selamanya.
      timers.current.push(window.setTimeout(() => setState("idle"), 20_000));
    };
    const onClick = (event: MouseEvent) => {
      if (navigatesAway(event)) start();
    };
    const cancel = () => {
      clear();
      setState("idle");
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener(START_EVENT, start);
    window.addEventListener(CANCEL_EVENT, cancel);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(START_EVENT, start);
      window.removeEventListener(CANCEL_EVENT, cancel);
      clear();
    };
  }, []);

  // Alamat berganti: halaman baru sudah tampil (atau kerangkanya), jadi bilah diselesaikan lalu disembunyikan.
  const query = searchParams.toString();
  useEffect(() => {
    setState((current) => {
      if (current !== "loading") return current;
      clear();
      timers.current.push(window.setTimeout(() => setState("idle"), 300));
      return "done";
    });
  }, [pathname, query]);

  if (state === "idle") return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5">
      <div
        className={
          state === "loading"
            ? "h-full w-4/5 origin-left bg-kunyit motion-safe:animate-[stx-progress_8s_cubic-bezier(0.1,0.7,0.2,1)_forwards]"
            : "h-full w-full bg-kunyit opacity-0 transition-opacity duration-300"
        }
      />
    </div>
  );
}
