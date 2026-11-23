import type { QualityReport, SummaryLayers } from "@/lib/pipeline/schemas";
import { sentences } from "@/lib/recordings/mindmap";

/**
 * Skor rubrik satu summary (docs/PLAN.md bagian 9 "Rubrik pemeriksaan mutu" dan bagian 24): rata-rata empat
 * kriteria, 0 sampai 100. `gaps` adalah celah kelengkapan yang dihitung pasti (`coverageGaps`).
 */

export const MAX_INTI_SENTENCES = 5;

export interface RubricScore {
  sesuaiSumber: boolean;
  lengkap: boolean;
  /** Skor pemeriksa AI, 1 sampai 5. */
  mudahDipahami: number;
  ringkas: boolean;
  /** Rata-rata keempat kriteria, 0 sampai 100. */
  skor: number;
  /** Jumlah masalah per jenis, untuk laporan. */
  masalah: { tidakDidukung: number; topikHilang: number; sulitDipahami: number };
}

export function scoreRubric(layers: SummaryLayers, quality: QualityReport, gaps: ReadonlyArray<unknown>): RubricScore {
  const count = (jenis: QualityReport["masalah"][number]["jenis"]) => quality.masalah.filter((m) => m.jenis === jenis).length;
  const tidakDidukung = count("tidak_didukung");
  const topikHilang = count("topik_hilang") + gaps.length;
  const sesuaiSumber = tidakDidukung === 0;
  const lengkap = topikHilang === 0;
  const ringkas = sentences(layers.inti).length <= MAX_INTI_SENTENCES;
  const mudahDipahami = quality.skorMudahDipahami;
  const parts = [sesuaiSumber ? 1 : 0, lengkap ? 1 : 0, mudahDipahami / 5, ringkas ? 1 : 0];
  return {
    sesuaiSumber,
    lengkap,
    mudahDipahami,
    ringkas,
    skor: Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100),
    masalah: { tidakDidukung, topikHilang, sulitDipahami: count("sulit_dipahami") },
  };
}

export function average(values: number[]): number | null {
  return values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;
}
