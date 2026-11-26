import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Translate } from "@/lib/i18n/locales";
import { getT } from "@/lib/i18n/server";
import type { MindMap, MindMapKind, MindMapNode } from "@/lib/recordings/mindmap";
import { formatDateTime } from "@/lib/recordings/format";
import { cn } from "@/lib/utils";
import { MindMapControls } from "./mind-map-controls";
import { MapDownload } from "./map-download";
import { TimeButton } from "./player";

/**
 * Mind map berbentuk pohon (docs/PLAN.md bagian 23 dan 33): judul rekaman di pusat, cabang yang bisa dibuka dan
 * ditutup, ranting berupa kalimat utuh. Kedalamannya mengikuti bentuk per jenis sesi (mis. isu → usulan → alasan).
 * Garis penghubung digambar dengan CSS, jadi tetap terbaca di HP.
 */

const BADGE_LABEL: Partial<Record<MindMapKind, string>> = {
  usulan: "Usulan",
  pro: "Pro",
  kontra: "Kontra",
  keputusan: "Keputusan",
  kode: "Kode",
  contoh: "Contoh",
};
const BADGE_CLASS: Partial<Record<MindMapKind, string>> = {
  usulan: "bg-secondary text-secondary-foreground",
  pro: "bg-daun/15 text-daun",
  kontra: "bg-destructive/10 text-destructive",
  keputusan: "bg-nila-latar text-white",
  kode: "bg-secondary text-secondary-foreground",
  contoh: "bg-accent text-accent-foreground",
};

function Badge({ kind, t }: { kind: MindMapKind; t: Translate }) {
  const label = BADGE_LABEL[kind];
  if (!label) return null;
  return <span className={cn("h-fit shrink-0 rounded px-1.5 py-0.5 text-xs font-bold", BADGE_CLASS[kind])}>{t(label)}</span>;
}

const MARK_LABEL = { penting: "Penting", selesai: "Selesai" } as const;
const MARK_CLASS = { penting: "bg-kunyit text-kunyit-foreground", selesai: "bg-daun/15 text-daun" } as const;

/** Warna cabang hasil suntingan (docs/PLAN.md bagian 35), dari token peta 1–8. */
const colorOf = (node: MindMapNode) => (node.color ? `var(--peta-${node.color})` : undefined);

function Text({ node, t }: { node: MindMapNode; t: Translate }) {
  return (
    <span className="min-w-0">
      <span className={node.kind === "kutipan" ? "italic" : undefined}>
        {node.color && (
          <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-full align-middle" style={{ backgroundColor: colorOf(node) }} />
        )}
        {node.kind === "kutipan" ? `“${node.text}”` : node.text}
        {node.by && <span className="text-muted-foreground"> — {t("oleh {nama}", { nama: node.by })}</span>}
      </span>
      {node.marks?.map((mark) => (
        <span key={mark} className={cn("ml-1.5 inline-block rounded px-1.5 py-0.5 align-middle text-xs font-bold", MARK_CLASS[mark])}>
          {t(MARK_LABEL[mark])}
        </span>
      ))}
      {node.note && <span className="mt-0.5 block text-sm font-normal not-italic text-muted-foreground">{node.note}</span>}
    </span>
  );
}

function Branch({ node, depth, t }: { node: MindMapNode; depth: number; t: Translate }) {
  const top = depth === 0;
  if (node.children.length === 0) {
    return (
      <li className="relative flex gap-2 py-1.5 pl-5 text-[15px] leading-snug text-foreground/85 before:absolute before:top-[1.05rem] before:left-0 before:h-px before:w-3.5 before:bg-border">
        {node.ms !== null && <TimeButton ms={node.ms} className="h-fit shrink-0" />}
        <Badge kind={node.kind} t={t} />
        <Text node={node} t={t} />
      </li>
    );
  }
  return (
    <li
      className={cn(
        "relative pl-5",
        top
          ? "pt-3 before:absolute before:top-[1.6rem] before:left-0 before:h-0.5 before:w-4 before:bg-nila/30"
          : "pt-1.5 before:absolute before:top-[1.15rem] before:left-0 before:h-px before:w-3.5 before:bg-border",
      )}
    >
      <details open className="group">
        <summary
          className={cn(
            "flex w-fit max-w-full cursor-pointer list-none items-start gap-2 rounded-lg [&::-webkit-details-marker]:hidden",
            top ? "border border-border bg-background px-3 py-2 hover:border-nila/50" : "py-0.5 hover:text-nila",
          )}
          style={top && node.color ? { borderColor: colorOf(node), borderLeftWidth: 4 } : undefined}
        >
          <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
          <Badge kind={node.kind} t={t} />
          <span
            className={cn(
              top ? "font-bold" : "text-[15px] font-semibold leading-snug",
              node.kind === "tindak-lanjut" ? "text-daun" : top ? "text-nila-pekat" : "text-foreground/90",
            )}
          >
            <Text node={node} t={t} />
          </span>
          {node.ms !== null && <TimeButton ms={node.ms} className="h-fit shrink-0" />}
        </summary>
        <ul className="mt-1 ml-5 flex flex-col border-l border-border">
          {node.children.map((child, i) => (
            <Branch key={i} node={child} depth={depth + 1} t={t} />
          ))}
        </ul>
      </details>
    </li>
  );
}

export async function MindMapTree({
  map,
  edited,
  action,
}: {
  map: MindMap;
  /** Mind map ini hasil suntingan manusia (docs/PLAN.md bagian 35): siapa dan kapan terakhir. */
  edited?: { by: string | null; at: string | null } | null;
  /** Tombol "Sunting" untuk yang boleh menyunting. */
  action?: ReactNode;
}) {
  const t = await getT();
  return (
    <div data-mindmap className="rounded-2xl border border-border bg-card px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="w-fit max-w-full rounded-xl bg-nila-latar px-4 py-2.5 text-base font-bold leading-snug text-white">{map.center}</p>
        <div className="flex flex-wrap items-center gap-1">
          {action}
          <MindMapControls />
          <MapDownload source={{ kind: "mindmap", map }} filename={`mind-map-${map.center.slice(0, 40)}`} />
        </div>
      </div>
      {edited && (
        <p className="mt-2 text-sm text-muted-foreground">
          {!edited.at
            ? t("Disunting manusia.")
            : edited.by
              ? t("Disunting {nama}, {waktu}.", { nama: edited.by, waktu: formatDateTime(edited.at, t) })
              : t("Disunting manusia, {waktu}.", { waktu: formatDateTime(edited.at, t) })}
        </p>
      )}
      <ul aria-label={t("Cabang mind map")} className="mt-1 ml-5 flex flex-col border-l-2 border-nila/30">
        {map.branches.map((branch, i) => (
          <Branch key={i} node={branch} depth={0} t={t} />
        ))}
      </ul>
    </div>
  );
}
