/**
 * Alur pemrosesan berantai (docs/PLAN.md bagian 26). Di paket gratis Cloudflare satu pemanggilan Worker hanya boleh
 * membuat 50 permintaan keluar (Neon, Deepgram), jadi rekaman panjang tidak bisa diproses dalam satu instance
 * Workflow. Setiap instance mengerjakan satu unit kecil lalu memulai instance lanjutan; unit yang sudah selesai
 * (tersimpan di database) dilewati, sehingga proses ulang melanjutkan dari tahap terakhir.
 *
 * Fungsi di sini murni (tanpa I/O) supaya urutan unitnya bisa diuji.
 */

/** Batas per instance supaya permintaan keluar tetap jauh di bawah 50. */
export const CHUNKS_PER_HOP = 6;
export const PARTS_PER_HOP = 3;
export const SPEAKERS_PER_HOP = 3;
/** Collective Brain yang mulai menyusun versinya per instance (tiap brain ±3 permintaan keluar). */
export const BRAINS_PER_HOP = 5;
/** Pengaman dari rantai yang tidak berujung. */
export const MAX_HOPS = 100;

/** Data yang dibawa dari satu instance ke instance lanjutan. */
export interface ChainParams {
  recordingId: string;
  ownerId: string;
  /** Urutan instance dalam rantai ini, mulai 0. */
  hop?: number;
  /** Id instance pertama rantai ini; dasar id instance lanjutan. */
  chainId?: string;
  /** Potongan audio yang sudah ditranskripsi di rantai ini (termasuk yang tidak berisi ucapan). */
  chunksDone?: number[];
  /** Pembicara yang sudah dirangkum atau dilewati di rantai ini. */
  speakersDone?: number[];
  /** Unit opsional yang gagal dan dilewati (mis. "format"). */
  skipped?: string[];
  /**
   * Summary dasar disusun ulang walau sudah ada ("Susun ulang summary", docs/PLAN.md bagian 30). Dimatikan setelah
   * summary baru tersimpan; sisa rantainya ditandai `RESUMMARY_DONE`.
   */
  resummarize?: boolean;
}

/**
 * Penanda di `skipped` untuk rantai susun ulang summary: ringkasan pembicara dan saran koneksi dilewati, karena
 * keduanya tidak bergantung pada konteks Main Brain dan sudah ada.
 */
export const RESUMMARY_DONE = "ulang-summary";

export type Unit =
  | { kind: "transcribe-stream" }
  | { kind: "transcribe-chunks"; chunkSeqs: number[] }
  | { kind: "extract"; partSeqs: number[] }
  | { kind: "summary" }
  | { kind: "format" }
  | { kind: "speakers"; speakers: number[] }
  | { kind: "finish" };

export interface ChainInput {
  layout: "stream" | "standalone";
  chunkSeqs: number[];
  segmentCount: number;
  transcribedChunks: number[];
  /** Jumlah bagian transkrip; `null` bila transkrip belum ada. */
  partCount: number | null;
  extractedParts: number[];
  hasSummary: boolean;
  hasKhusus: boolean;
  formatApplicable: boolean;
  /** Pembicara yang layak dirangkum; hanya dihitung bila tahap sebelumnya sudah selesai. */
  speakerCandidates?: number[];
  params: ChainParams;
}

/** Unit yang belum selesai sebelum tahap pembicara; `null` berarti lanjut ke pembicara/penyelesaian. */
export function nextUnitBeforeSpeakers(input: ChainInput): Exclude<Unit, { kind: "speakers" } | { kind: "finish" }> | null {
  const done = new Set([...input.transcribedChunks, ...(input.params.chunksDone ?? [])]);
  if (input.layout === "stream") {
    if (input.segmentCount === 0) return { kind: "transcribe-stream" };
  } else {
    const pending = input.chunkSeqs.filter((seq) => !done.has(seq));
    if (pending.length > 0) return { kind: "transcribe-chunks", chunkSeqs: pending.slice(0, CHUNKS_PER_HOP) };
  }
  if (input.partCount !== null) {
    const extracted = new Set(input.extractedParts);
    const missing = Array.from({ length: input.partCount }, (_, i) => i).filter((i) => !extracted.has(i));
    if (missing.length > 0) return { kind: "extract", partSeqs: missing.slice(0, PARTS_PER_HOP) };
  }
  if (!input.hasSummary || input.params.resummarize) return { kind: "summary" };
  if (input.formatApplicable && !input.hasKhusus && !(input.params.skipped ?? []).includes("format")) return { kind: "format" };
  return null;
}

/**
 * Rantai berhenti di "Transkrip siap" (docs/PLAN.md bagian 29) bila summary belum diminta: transkripsi tetap berjalan,
 * tetapi ekstraksi dan tahap sesudahnya menunggu tombol "Buat summary". Rekaman yang sudah punya summary tidak
 * tertahan, supaya tahap sesudahnya (bagian khusus, pembicara) tetap selesai saat diproses ulang.
 */
export function waitsForSummaryRequest(
  unit: Pick<Unit, "kind"> | null,
  state: { summaryRequested: boolean; hasSummary: boolean },
): boolean {
  if (state.summaryRequested || state.hasSummary) return false;
  return unit === null || !unit.kind.startsWith("transcribe");
}

/** Unit pembicara berikutnya, atau penyelesaian bila semua pembicara sudah dirangkum. */
export function nextSpeakerUnit(candidates: number[], params: ChainParams): Extract<Unit, { kind: "speakers" } | { kind: "finish" }> {
  if ((params.skipped ?? []).includes(RESUMMARY_DONE)) return { kind: "finish" };
  const done = new Set(params.speakersDone ?? []);
  const pending = candidates.filter((speaker) => !done.has(speaker));
  return pending.length > 0 ? { kind: "speakers", speakers: pending.slice(0, SPEAKERS_PER_HOP) } : { kind: "finish" };
}

/**
 * Id instance lanjutan. Selalu sama untuk hop yang sama dalam satu rantai, sehingga langkah "lanjutkan" yang diulang
 * tidak membuat rantai kedua. Rantai baru dari "Proses ulang" punya instance pertama lain, jadi id-nya tidak bertabrakan.
 */
export function nextInstanceId(params: ChainParams, currentInstanceId: string): string {
  return `${params.chainId ?? currentInstanceId}-h${(params.hop ?? 0) + 1}`;
}

/** Parameter instance lanjutan. */
export function continuation(params: ChainParams, currentInstanceId: string, patch: Partial<ChainParams> = {}): ChainParams {
  return {
    recordingId: params.recordingId,
    ownerId: params.ownerId,
    hop: (params.hop ?? 0) + 1,
    chainId: params.chainId ?? currentInstanceId,
    chunksDone: params.chunksDone ?? [],
    speakersDone: params.speakersDone ?? [],
    skipped: params.skipped ?? [],
    ...(params.resummarize ? { resummarize: true } : {}),
    ...patch,
  };
}
