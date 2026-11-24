"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

const VIEWS = ["peta", "mindmap"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { peta: "Peta konsep", mindmap: "Mind map" };

/**
 * Pilihan tampilan peta pengetahuan (docs/PLAN.md bagian 23): peta konsep atau mind map. Isi kedua tampilan
 * digambar server; komponen ini hanya memilih yang terlihat.
 */
export function KnowledgeViews({ conceptMap, mindMap }: { conceptMap: ReactNode; mindMap: ReactNode }) {
  const t = useT();
  const id = useId();
  const [view, setView] = useState<View>("peta");

  // Pola tablist WAI-ARIA: panah kiri/kanan berpindah tab, Home/End ke tab pertama/terakhir.
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = VIEWS.indexOf(view);
    const target: Record<string, number> = {
      ArrowRight: (index + 1) % VIEWS.length,
      ArrowLeft: (index + VIEWS.length - 1) % VIEWS.length,
      Home: 0,
      End: VIEWS.length - 1,
    };
    if (!(event.key in target)) return;
    event.preventDefault();
    const next = VIEWS[target[event.key]];
    setView(next);
    document.getElementById(`${id}-${next}-tab`)?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label={t("Tampilan peta pengetahuan")} className="flex w-fit gap-1 rounded-lg bg-secondary p-1">
        {VIEWS.map((v) => (
          <button
            key={v}
            id={`${id}-${v}-tab`}
            type="button"
            role="tab"
            aria-selected={view === v}
            aria-controls={`${id}-${v}`}
            tabIndex={view === v ? 0 : -1}
            onClick={() => setView(v)}
            onKeyDown={onKeyDown}
            className={cn(
              "tap rounded-md px-3 py-1.5 text-sm font-semibold transition-colors",
              view === v ? "bg-card text-nila-pekat shadow-sm" : "text-muted-foreground hover:text-nila-pekat",
            )}
          >
            {t(VIEW_LABEL[v])}
          </button>
        ))}
      </div>
      <div id={`${id}-peta`} role="tabpanel" tabIndex={0} aria-labelledby={`${id}-peta-tab`} hidden={view !== "peta"}>
        {conceptMap}
      </div>
      <div id={`${id}-mindmap`} role="tabpanel" tabIndex={0} aria-labelledby={`${id}-mindmap-tab`} hidden={view !== "mindmap"}>
        {mindMap}
      </div>
    </div>
  );
}
