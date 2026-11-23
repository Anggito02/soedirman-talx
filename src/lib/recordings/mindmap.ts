import type { SummaryLayers } from "@/lib/pipeline/schemas";

/**
 * Mind map dari summary, tanpa AI (docs/PLAN.md bagian 23): pusat = judul rekaman, cabang = topik di "Rincian per
 * topik", ranting = kalimat penjelasan tiap topik, ditambah cabang tindak lanjut bila ada.
 */

export interface MindMapBranch {
  /** `topik` untuk cabang dari Rincian per topik, `tindak-lanjut` untuk cabang tindak lanjut. */
  kind: "topik" | "tindak-lanjut";
  title: string;
  /** Awal bagian rekaman yang dirujuk, untuk tombol cap waktu; `null` bila tidak diketahui. */
  ms: number | null;
  leaves: Array<{ text: string; ms: number | null }>;
}

export interface MindMap {
  center: string;
  branches: MindMapBranch[];
}

const MAX_LEAVES = 6;
const MAX_FOLLOW_UPS = 8;

/** Memecah paragraf menjadi kalimat. Titik pada angka ("1.500") dan singkatan pendek tidak memotong kalimat. */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý0-9"“(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function buildMindMap(
  layers: SummaryLayers,
  title: string,
  timeOf: (sumber: number[]) => number | null,
  followUpTitle: string,
): MindMap {
  const branches: MindMapBranch[] = layers.topik.map((topic) => {
    const ms = timeOf(topic.sumber);
    return {
      kind: "topik",
      title: topic.judul,
      ms,
      leaves: sentences(topic.isi)
        .slice(0, MAX_LEAVES)
        .map((text) => ({ text, ms: null })),
    };
  });
  if (layers.tindakLanjut.length > 0) {
    branches.push({
      kind: "tindak-lanjut",
      title: followUpTitle,
      ms: null,
      leaves: layers.tindakLanjut.slice(0, MAX_FOLLOW_UPS).map((item) => ({ text: item.teks, ms: timeOf(item.sumber) })),
    });
  }
  return { center: title, branches };
}
