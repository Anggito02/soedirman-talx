"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import { TAB_LABEL, type RecordingTab } from "@/lib/prefs/tabs";
import { cn } from "@/lib/utils";
import { TimeJumpContext } from "./time-jump";

export interface TabPanel<T extends string = RecordingTab> {
  id: T;
  content: ReactNode;
  /** Cap waktu di tab ini membuka tab Transkrip di bagian itu. */
  jumps?: boolean;
}

/** Menulis tab terpilih ke alamat tanpa memuat ulang halaman, supaya tombol kembali dan link tetap mengarah ke sini. */
function writeTab(tab: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("bagian", tab);
  url.searchParams.delete("segmen");
  window.history.replaceState(window.history.state, "", url);
}

/** Segmen transkrip terakhir yang mulai sebelum atau tepat di `ms`. */
function segmentAt(root: HTMLElement, ms: number): HTMLElement | null {
  let found: HTMLElement | null = null;
  for (const el of root.querySelectorAll<HTMLElement>("[data-start-ms]")) {
    if (Number(el.dataset.startMs) > ms) break;
    found = el;
  }
  return found;
}

/** Navbar tab halaman rekaman (docs/PLAN.md bagian 40). */
export function RecordingTabs({ panels, initial }: { panels: TabPanel[]; initial: RecordingTab }) {
  const t = useT();
  const labels = Object.fromEntries(panels.map((p) => [p.id, t(TAB_LABEL[p.id])])) as Record<RecordingTab, string>;
  return <ContentTabs panels={panels} initial={initial} labels={labels} ariaLabel={t("Bagian rekaman")} />;
}

/**
 * Navbar tab umum: halaman rekaman (bagian 40) dan rekap brain (bagian 44). Semua isi dirender server; komponen ini
 * hanya memilih yang terlihat, jadi isian dan penyunting di tab lain tidak hilang saat berpindah. `labels` sudah
 * diterjemahkan.
 */
export function ContentTabs<T extends string>({
  panels,
  initial,
  labels,
  ariaLabel,
}: {
  panels: TabPanel<T>[];
  initial: T;
  labels: Record<T, string>;
  ariaLabel: string;
}) {
  // Tab pilihan pengguna. Bila tab itu hilang (versi lain tanpa summary, atau setelah data dimuat ulang), halaman
  // kembali ke tab awal yang baru, supaya isi tidak kosong.
  const [picked, setPicked] = useState<T | null>(null);
  const active = picked !== null && panels.some((p) => p.id === picked) ? picked : initial;
  const [jumpTo, setJumpTo] = useState<{ ms: number; n: number } | null>(null);
  const buttons = useRef(new Map<T, HTMLButtonElement>());
  const transcript = useRef<HTMLDivElement>(null);
  const hasTranscript = panels.some((p) => p.id === "transkrip");

  const choose = useCallback((tab: T) => {
    setPicked(tab);
    writeTab(tab);
  }, []);

  const jump = useCallback(
    (ms: number) => {
      // Cap waktu hanya aktif bila ada tab Transkrip (`hasTranscript`).
      choose("transkrip" as T);
      setJumpTo((previous) => ({ ms, n: (previous?.n ?? 0) + 1 }));
    },
    [choose],
  );

  // Setelah tab Transkrip terlihat, gulir ke segmen yang sedang diputar. Segmen memakai `content-visibility`, jadi
  // tingginya baru pasti setelah terlihat: gulir langsung, lalu koreksi sekali setelah tata letaknya tenang.
  useEffect(() => {
    if (!jumpTo || !transcript.current) return;
    const segment = segmentAt(transcript.current, jumpTo.ms);
    if (!segment) return;
    segment.scrollIntoView({ block: "center" });
    // Tombol cap waktu yang diklik kini tersembunyi; fokus pindah ke segmen tujuan supaya posisi keyboard tidak hilang.
    segment.tabIndex = -1;
    segment.focus({ preventScroll: true });
    const settle = window.setTimeout(() => segment.scrollIntoView({ block: "center" }), 120);
    return () => window.clearTimeout(settle);
  }, [jumpTo]);

  // Tab terpilih ikut terlihat di navbar yang digeser ke samping (HP). Hanya navbar yang digeser, bukan halaman, dan
  // tidak saat halaman baru dibuka.
  const list = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const button = buttons.current.get(active);
    const bar = list.current;
    if (!button || !bar) return;
    if (button.offsetLeft < bar.scrollLeft) bar.scrollLeft = button.offsetLeft;
    else if (button.offsetLeft + button.offsetWidth > bar.scrollLeft + bar.clientWidth) {
      bar.scrollLeft = button.offsetLeft + button.offsetWidth - bar.clientWidth;
    }
  }, [active]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = panels.findIndex((p) => p.id === active);
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % panels.length
        : event.key === "ArrowLeft"
          ? (index - 1 + panels.length) % panels.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? panels.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    const tab = panels[next].id;
    choose(tab);
    buttons.current.get(tab)?.focus();
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="sticky top-0 z-20 -mx-5 border-b border-border bg-background/95 px-5 backdrop-blur sm:-mx-8 sm:px-8">
        <div ref={list} role="tablist" aria-label={ariaLabel} onKeyDown={onKeyDown} className="relative -mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
          {panels.map((panel) => {
            const selected = panel.id === active;
            return (
              <button
                key={panel.id}
                ref={(el) => {
                  if (el) buttons.current.set(panel.id, el);
                  else buttons.current.delete(panel.id);
                }}
                type="button"
                role="tab"
                id={`tab-${panel.id}`}
                aria-selected={selected}
                aria-controls={`panel-${panel.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => choose(panel.id)}
                className={cn(
                  "tap shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition-colors",
                  selected ? "border-kunyit text-nila-pekat" : "border-transparent text-muted-foreground hover:text-nila-pekat",
                  panel.id === "zona-berbahaya" && !selected && "hover:text-destructive",
                )}
              >
                {labels[panel.id]}
              </button>
            );
          })}
        </div>
      </div>
      {panels.map((panel) => (
        <div
          key={panel.id}
          ref={panel.id === "transkrip" ? transcript : undefined}
          role="tabpanel"
          id={`panel-${panel.id}`}
          aria-labelledby={`tab-${panel.id}`}
          hidden={panel.id !== active}
          className="flex flex-col gap-12"
        >
          {panel.jumps && hasTranscript ? <TimeJumpContext.Provider value={jump}>{panel.content}</TimeJumpContext.Provider> : panel.content}
        </div>
      ))}
    </div>
  );
}
