import { ChevronRight } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import type { MindMap } from "@/lib/recordings/mindmap";
import { MindMapControls } from "./mind-map-controls";
import { TimeButton } from "./player";

/**
 * Mind map berbentuk pohon (docs/PLAN.md bagian 23): judul rekaman di pusat, cabang per topik yang bisa dibuka dan
 * ditutup, ranting berupa kalimat penjelasannya. Garis penghubung digambar dengan CSS, jadi tetap terbaca di HP.
 */
export async function MindMapTree({ map }: { map: MindMap }) {
  const t = await getT();
  return (
    <div data-mindmap className="rounded-2xl border border-border bg-card px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="w-fit max-w-full rounded-xl bg-nila-latar px-4 py-2.5 text-base font-bold leading-snug text-white">{map.center}</p>
        <MindMapControls />
      </div>
      <ul aria-label={t("Cabang mind map")} className="mt-1 ml-5 flex flex-col border-l-2 border-nila/30">
        {map.branches.map((branch, i) => (
          <li key={i} className="relative pt-3 pl-5 before:absolute before:top-[1.6rem] before:left-0 before:h-0.5 before:w-4 before:bg-nila/30">
            <details open className="group">
              <summary className="flex w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 hover:border-nila/50 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
                <span className={branch.kind === "tindak-lanjut" ? "font-bold text-daun" : "font-bold text-nila-pekat"}>{branch.title}</span>
                {branch.ms !== null && <TimeButton ms={branch.ms} />}
              </summary>
              {branch.leaves.length > 0 && (
                <ul className="mt-1 ml-5 flex flex-col border-l border-border">
                  {branch.leaves.map((leaf, j) => (
                    <li
                      key={j}
                      className="relative flex gap-2 py-1.5 pl-5 text-[15px] leading-snug text-foreground/85 before:absolute before:top-[1.05rem] before:left-0 before:h-px before:w-3.5 before:bg-border"
                    >
                      {leaf.ms !== null && <TimeButton ms={leaf.ms} className="h-fit shrink-0" />}
                      <span>{leaf.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
