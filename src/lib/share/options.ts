import { canEdit } from "@/lib/brains/labels";
import type { BrainRole } from "@/lib/brains/queries";

/** Versi summary yang boleh dibagikan pengguna: `null` = summary dasar (pemilik rekaman), selain itu Collective Brain. */
export interface ShareOption {
  brainId: string | null;
  label: string;
}

/**
 * Pilihan versi di modal Bagikan (docs/PLAN.md bagian 27): summary dasar oleh pemilik rekaman, versi Collective Brain
 * oleh editor dan pemiliknya. Dipakai halaman rekaman dan halaman Kelola Link, supaya keduanya sama.
 */
export function shareOptionsFor(input: {
  owner: boolean;
  hasSummary: boolean;
  baseLabel: string;
  versionBrains: { id: string; name: string; type: string; role: BrainRole }[];
}): ShareOption[] {
  return [
    ...(input.owner && input.hasSummary ? [{ brainId: null, label: input.baseLabel }] : []),
    ...input.versionBrains.filter((b) => b.type === "collective" && canEdit(b.role)).map((b) => ({ brainId: b.id, label: b.name })),
  ];
}
