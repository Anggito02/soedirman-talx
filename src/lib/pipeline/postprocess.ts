import type { BrainSummary, Extraction, SpeakerSummary, SummaryLayers } from "./schemas";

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

const words = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );

/** Kemiripan dua teks berdasarkan kata yang sama (Jaccard), 0 sampai 1. */
export function similarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (wa.size === 0 || wb.size === 0) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / (wa.size + wb.size - shared);
}

/**
 * Menggabungkan butir yang hampir sama (mis. tugas yang sama disebut di dua bagian rekaman): butir
 * pertama dipertahankan, sumbernya digabung. `sameGroup` membatasi perbandingan, mis. jenis tindak lanjut.
 */
export function mergeSimilar<T extends WithSources & { teks: string }>(
  items: T[],
  sameGroup: (a: T, b: T) => boolean = () => true,
  threshold = 0.6,
): T[] {
  const kept: T[] = [];
  for (const item of items) {
    const twin = kept.find((k) => sameGroup(k, item) && similarity(k.teks, item.teks) >= threshold);
    if (twin) twin.sumber = [...new Set([...twin.sumber, ...item.sumber])];
    else kept.push({ ...item, sumber: [...item.sumber] });
  }
  return kept;
}

export function cleanSummary(summary: SummaryLayers, validSeqs: ReadonlySet<number>): CleanResult {
  const poinKunci = mergeSimilar(keepSupported(summary.poinKunci, validSeqs)).slice(0, 9);
  const topik = keepSupported(summary.topik, validSeqs).slice(0, 12);
  const tindakLanjut = mergeSimilar(
    keepSupported(summary.tindakLanjut, validSeqs),
    (a, b) => a.jenis === b.jenis,
  ).slice(0, 12);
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

export interface CoverageGap {
  jenis: "topik_hilang";
  butir: string;
  alasan: string;
}

/**
 * Pemeriksaan kelengkapan tanpa AI: setiap tindak lanjut dari ekstraksi, dan setiap bagian rekaman,
 * harus terwakili di summary lewat rujukan sumbernya. Pemeriksa AI terbukti melewatkan detail yang
 * hilang (uji 14 Nov 2026: gotong royong dan anggaran tidak masuk summary, skor mutu tetap 5).
 */
export function coverageGaps(
  parts: Array<{ partSeq: number; data: Extraction }>,
  summary: SummaryLayers,
): CoverageGap[] {
  const covered = new Set(
    [...summary.poinKunci, ...summary.topik, ...summary.tindakLanjut].flatMap((item) => item.sumber),
  );
  const touches = (sumber: number[]) => sumber.some((s) => covered.has(s));
  const gaps: CoverageGap[] = [];
  for (const part of parts) {
    const all = [
      ...part.data.poinKunci,
      ...part.data.konsep,
      ...part.data.hubungan,
      ...part.data.kutipan,
      ...part.data.tindakLanjut,
    ].flatMap((item) => item.sumber);
    if (all.length > 0 && !touches(all)) {
      gaps.push({
        jenis: "topik_hilang",
        butir: part.data.judul,
        alasan: `Bagian ${part.partSeq + 1} ("${part.data.judul}") sama sekali tidak terwakili di summary.`,
      });
      continue;
    }
    for (const item of part.data.tindakLanjut) {
      if (!touches(item.sumber)) {
        gaps.push({
          jenis: "topik_hilang",
          butir: item.teks,
          alasan: `Tindak lanjut (${item.jenis}) ini ada di bahan sumber tetapi tidak muncul di summary.`,
        });
      }
    }
  }
  return gaps;
}

/** Ringkasan satu pembicara: hanya butir yang bersumber dari ucapan orang itu sendiri. */
export function cleanSpeakerSummary(summary: SpeakerSummary, ownSeqs: ReadonlySet<number>): SpeakerSummary {
  const tidy = (items: SpeakerSummary["pokok"], max: number) => mergeSimilar(keepSupported(items, ownSeqs)).slice(0, max);
  return {
    nama: summary.nama,
    pokok: tidy(summary.pokok, 6),
    kekhawatiran: tidy(summary.kekhawatiran, 6),
    usulan: tidy(summary.usulan, 6),
    pertanyaan: tidy(summary.pertanyaan, 6),
  };
}

/**
 * Merapikan summary brain: rujukan rekaman di luar daftar dibuang, butir yang tidak merujuk rekaman
 * mana pun dibuang (tidak bisa ditelusuri), jumlah butir dibatasi, dan peta hanya memuat hubungan
 * antarkonsep yang ada di daftar.
 */
export function cleanBrainSummary(summary: BrainSummary, recordingCount: number): BrainSummary {
  const refs = (list: number[]) => [...new Set(list.filter((n) => n >= 1 && n <= recordingCount))].sort((a, b) => a - b);
  const supported = <T extends { rekaman: number[] }>(items: T[], max: number): T[] =>
    items
      .map((item) => ({ ...item, rekaman: refs(item.rekaman) }))
      .filter((item) => item.rekaman.length > 0)
      .slice(0, max);

  const seen = new Set<string>();
  const konsep = summary.peta.konsep
    .filter((k) => {
      const key = k.nama.trim().toLowerCase();
      // Label pembicara bukan konsep.
      if (seen.has(key) || /^pembicara \d+$/.test(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12);
  const names = new Set(konsep.map((k) => k.nama.trim().toLowerCase()));
  const hubungan = summary.peta.hubungan.filter(
    (h) => h.dari !== h.ke && names.has(h.dari.trim().toLowerCase()) && names.has(h.ke.trim().toLowerCase()),
  );

  return {
    ...summary,
    tema: supported(summary.tema, 8),
    poinKunci: supported(summary.poinKunci, 12),
    tindakLanjut: supported(summary.tindakLanjut, 30),
    keterkaitan: supported(summary.keterkaitan, 8),
    // Perbedaan selalu antara dua rekaman atau lebih; butir dengan satu rujukan tidak bisa benar, dan angka yang hanya
    // berbeda karena koma yang hilang adalah salah dengar (bagian 43).
    perbedaan: supported(summary.perbedaan, 8).filter((item) => item.rekaman.length >= 2 && !isDecimalSlip(item.teks)),
    peta: { konsep, hubungan },
  };
}

const wordList = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);

/**
 * Perbedaan yang disimpan (docs/PLAN.md bagian 43): butir draf, dikurangi yang ditandai pemeriksa. Sebuah butir
 * dianggap ditandai bila masalahnya di bagian perbedaan dan kutipannya cocok dengan teks butir: salah satu memuat yang
 * lain, atau minimal 60% kata kutipan ada di butir itu. Tulis ulang AI sering menghapus semua perbedaan, termasuk yang
 * benar, jadi bagian ini disaring kode.
 */
export function settleDifferences(
  draft: BrainSummary["perbedaan"],
  issues: ReadonlyArray<{ bagian: string; kutipan: string }>,
): BrainSummary["perbedaan"] {
  const quotes = issues
    .filter((issue) => issue.bagian.toLowerCase().startsWith("perbedaan") && issue.kutipan.trim())
    .map((issue) => wordList(issue.kutipan));
  return draft.filter((item) => {
    const text = wordList(item.teks);
    const joined = text.join(" ");
    const vocab = new Set(text);
    return !quotes.some((quote) => {
      if (quote.length === 0) return false;
      const q = quote.join(" ");
      if (joined.includes(q) || q.includes(joined)) return true;
      return quote.filter((w) => vocab.has(w)).length / quote.length >= 0.6;
    });
  });
}

/**
 * Butir perbedaan yang dua angkanya hanya berbeda karena pemisah desimal, misalnya "1,12 miliar" dan "112 miliar":
 * tanda transkrip kehilangan koma, bukan perbedaan antarrekaman (docs/PLAN.md bagian 43).
 */
export function isDecimalSlip(text: string): boolean {
  const numbers = [...new Set(text.replace(/rekaman\s+\d+/gi, "").match(/\d+(?:[.,]\d+)*/g) ?? [])];
  const digitsOnly = (n: string) => n.replace(/[.,]/g, "").replace(/^0+(?=\d)/, "");
  return numbers.some((a, i) => numbers.slice(i + 1).some((b) => digitsOnly(a) === digitsOnly(b)));
}

/**
 * Hasil tulis ulang summary brain hanya dipakai bila tidak membuang isi draf (docs/PLAN.md bagian 43): tema,
 * keterkaitan, poin kunci, tindak lanjut, dan peta yang terisi di draf tetap terisi, dan jumlah rekaman yang dirujuk
 * tidak berkurang. Hanya perbedaan yang boleh menjadi kosong, karena butir perbedaan paling sering keliru.
 */
export function keepsDraftContent(draft: BrainSummary, rewrite: BrainSummary): boolean {
  const required = ["tema", "keterkaitan", "poinKunci", "tindakLanjut"] as const;
  const sections = [...required, "perbedaan"] as const;
  if (required.some((key) => draft[key].length > 0 && rewrite[key].length === 0)) return false;
  if (draft.peta.konsep.length > 0 && rewrite.peta.konsep.length === 0) return false;
  const cited = (s: BrainSummary) => new Set(sections.flatMap((key) => s[key].flatMap((item) => item.rekaman))).size;
  return cited(rewrite) >= cited(draft);
}
