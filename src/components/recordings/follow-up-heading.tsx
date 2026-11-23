"use client";

import { CircleHelp, ListChecks, Scale } from "lucide-react";
import { useT } from "@/lib/i18n/client";

const KINDS = {
  keputusan: { label: "Keputusan", Icon: Scale, tone: "bg-daun/12 text-daun" },
  tugas: { label: "Tugas", Icon: ListChecks, tone: "bg-nila/10 text-nila" },
  pertanyaan: { label: "Pertanyaan yang masih terbuka", Icon: CircleHelp, tone: "bg-kunyit/20 text-accent-foreground" },
} as const;

/** Judul kelompok tindak lanjut (keputusan, tugas, pertanyaan), dengan ikon dan jumlah butirnya. */
export function FollowUpHeading({ kind, count }: { kind: keyof typeof KINDS; count: number }) {
  const t = useT();
  const { label, Icon, tone } = KINDS[kind];
  return (
    <h3 className="flex items-center gap-2.5 text-base font-bold text-nila-pekat">
      <span className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg ${tone}`}>
        <Icon className="size-4" aria-hidden="true" />
      </span>
      {t(label)}
      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{count}</span>
    </h3>
  );
}
