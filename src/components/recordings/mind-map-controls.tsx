"use client";

import type { MouseEvent } from "react";
import { useT } from "@/lib/i18n/client";

/** Buka atau tutup semua cabang mind map sekaligus; berguna untuk peta besar di layar HP (docs/PLAN.md bagian 23). */
export function MindMapControls() {
  const t = useT();
  const setAll = (open: boolean) => (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget
      .closest("[data-mindmap]")
      ?.querySelectorAll("details")
      .forEach((branch) => {
        branch.open = open;
      });
  };
  const button = "rounded-md px-2 py-1 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-nila-pekat";
  return (
    <div className="flex gap-1">
      <button type="button" onClick={setAll(true)} className={button}>
        {t("Buka semua")}
      </button>
      <button type="button" onClick={setAll(false)} className={button}>
        {t("Tutup semua")}
      </button>
    </div>
  );
}
