import type { Extraction, SummaryLayers } from "./schemas";

/**
 * Penyaringan setelah AI: butir tanpa sumber yang sah dibuang (docs/PLAN.md bagian 9: "Poin tanpa
 * sumber dibuang"), jumlah butir dirapikan, dan peta hanya memuat hubungan antarkonsep yang ada.
 */

interface WithSources {
  sumber: number[];
}

/** Menyisakan nomor sumber yang benar-benar ada, lalu membuang butir yang tidak punya sumber tersisa. */
export function keepSupported<T extends WithSources>(items: T[], validSeqs: ReadonlySet<number>): T[] {
  return items
    .map((item) => ({ ...item, sumber: [...new Set(item.sumber.filter((s) => validSeqs.has(s)))] }))
    .filter((item) => item.sumber.length > 0);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function cleanExtraction(extraction: Extraction, validSeqs: ReadonlySet<number>): Extraction {
  const konsep = keepSupported(extraction.konsep, validSeqs).slice(0, 12);
  return {
    judul: extraction.judul.slice(0, 120),
    poinKunci: keepSupported(extraction.poinKunci, validSeqs).slice(0, 12),
    konsep,
    hubungan: keepSupported(extraction.hubungan, validSeqs)
      .filter((h) => konsep.some((k) => sameName(k.nama, h.dari)) && konsep.some((k) => sameName(k.nama, h.ke)))
      .slice(0, 15),
    kutipan: keepSupported(extraction.kutipan, validSeqs).slice(0, 6),
    tindakLanjut: keepSupported(extraction.tindakLanjut, validSeqs).slice(0, 12),
  };
}

export interface CleanResult {
  layers: SummaryLayers;
  /** Jumlah butir yang dibuang karena tidak punya sumber; disimpan di catatan mutu. */
  dropped: number;
}

export function cleanSummary(summary: SummaryLayers, validSeqs: ReadonlySet<number>): CleanResult {
  const poinKunci = keepSupported(summary.poinKunci, validSeqs).slice(0, 9);
  const topik = keepSupported(summary.topik, validSeqs).slice(0, 12);
  const tindakLanjut = keepSupported(summary.tindakLanjut, validSeqs).slice(0, 12);
  const konsep = dedupeBy(summary.peta.konsep, (k) => k.nama.toLowerCase()).slice(0, 15);
  const hubungan = summary.peta.hubungan
    .filter((h) => konsep.some((k) => sameName(k.nama, h.dari)) && konsep.some((k) => sameName(k.nama, h.ke)))
    .slice(0, 20);
  const dropped =
    summary.poinKunci.length - poinKunci.length +
    (summary.topik.length - topik.length) +
    (summary.tindakLanjut.length - tindakLanjut.length);
  return {
    layers: { inti: summary.inti.trim(), poinKunci, topik, peta: { konsep, hubungan }, tindakLanjut },
    dropped: Math.max(0, dropped),
  };
}

function dedupeBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
