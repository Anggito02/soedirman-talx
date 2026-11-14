/**
 * Fungsi murni alur pemrosesan: menggabungkan transkrip potongan, memotongnya menjadi bagian,
 * dan menyiapkannya untuk instruksi AI. Tidak menyentuh jaringan, jadi mudah diuji.
 */

/** Potongan rekam langsung dan potongan unggahan besar tumpang-tindih sebanyak ini. */
export const CHUNK_OVERLAP_MS = 2_000;

/** Segmen yang avg_logprob-nya di bawah ini ditandai ragu (docs/PLAN.md bagian 10). */
export const UNCERTAIN_LOGPROB = -0.8;
/** Segmen yang kemungkinan bukan ucapan; dibuang. */
const NO_SPEECH_DROP = 0.8;

export interface ChunkWindow {
  seq: number;
  startMs: number;
  /** Akhir potongan pada lini waktu rekaman, bila diketahui. */
  endMs?: number | null;
}

export interface RawSegment {
  startMs: number;
  endMs: number;
  text: string;
  avgLogprob?: number;
  noSpeechProb?: number;
}

export interface PlacedSegment {
  seq: number;
  chunkSeq: number;
  startMs: number;
  endMs: number;
  text: string;
  avgLogprob: number | null;
  isUncertain: boolean;
}

/** Jarak nomor segmen antarpotongan, supaya nomor tetap urut walau potongan diproses terpisah. */
export const SEQ_PER_CHUNK = 10_000;

/**
 * Menaruh segmen hasil satu potongan pada lini waktu rekaman dan membuang bagian tumpang-tindih.
 *
 * Bila dua potongan tumpang-tindih (rekam langsung, unggahan besar yang dipotong), daerah itu dibagi
 * dua di tengahnya: potongan sebelumnya memiliki paruh pertama, potongan berikutnya paruh kedua.
 * Bila tidak tumpang-tindih (beberapa file yang digabung), batasnya adalah awal potongan berikutnya.
 * Dengan begitu setiap ucapan dihitung tepat satu kali.
 */
export function placeChunkSegments(
  chunk: ChunkWindow,
  nextChunk: ChunkWindow | undefined,
  segments: RawSegment[],
  previousChunk?: ChunkWindow,
): PlacedSegment[] {
  const lowerBound = previousChunk ? boundary(previousChunk, chunk) : -Infinity;
  const upperBound = nextChunk ? boundary(chunk, nextChunk) : Infinity;
  return segments
    .filter((s) => (s.noSpeechProb ?? 0) < NO_SPEECH_DROP)
    .map((s) => ({ ...s, startMs: s.startMs + chunk.startMs, endMs: s.endMs + chunk.startMs }))
    .filter((s) => s.startMs >= lowerBound && s.startMs < upperBound)
    .map((s, i) => ({
      seq: chunk.seq * SEQ_PER_CHUNK + i,
      chunkSeq: chunk.seq,
      startMs: s.startMs,
      endMs: s.endMs,
      text: s.text,
      avgLogprob: s.avgLogprob ?? null,
      isUncertain: s.avgLogprob !== undefined && s.avgLogprob < UNCERTAIN_LOGPROB,
    }));
}

/** Titik pembagi antara dua potongan berurutan. */
export function boundary(earlier: ChunkWindow, later: ChunkWindow): number {
  // Akhir yang tidak diketahui dianggap tumpang-tindih seperti potongan rekam langsung.
  const earlierEnd = earlier.endMs ?? later.startMs + CHUNK_OVERLAP_MS;
  return earlierEnd > later.startMs ? (later.startMs + earlierEnd) / 2 : later.startMs;
}

export interface SegmentRef {
  seq: number;
  startMs: number;
  endMs: number;
  text: string;
}

export interface Part {
  partSeq: number;
  fromSeq: number;
  toSeq: number;
  startMs: number;
  endMs: number;
}

/**
 * Memotong transkrip menjadi bagian untuk diekstraksi satu per satu (tahap 3).
 * Batas bagian selalu di antara segmen, tidak pernah di tengah kalimat. Bagian dibatasi jumlah kata
 * dan durasi supaya detail di tengah sesi panjang tidak hilang.
 */
export function splitIntoParts(
  segments: SegmentRef[],
  limits: { maxWords: number; maxMs: number } = { maxWords: 1_300, maxMs: 10 * 60_000 },
): Part[] {
  const parts: Part[] = [];
  let current: SegmentRef[] = [];
  let words = 0;
  const flush = () => {
    if (current.length === 0) return;
    parts.push({
      partSeq: parts.length,
      fromSeq: current[0].seq,
      toSeq: current[current.length - 1].seq,
      startMs: current[0].startMs,
      endMs: current[current.length - 1].endMs,
    });
    current = [];
    words = 0;
  };
  for (const segment of segments) {
    const segmentWords = countWords(segment.text);
    const tooLong = current.length > 0 && segment.endMs - current[0].startMs > limits.maxMs;
    if (current.length > 0 && (words + segmentWords > limits.maxWords || tooLong)) flush();
    current.push(segment);
    words += segmentWords;
  }
  flush();
  return parts;
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** "mm:ss" atau "j:mm:ss". */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Baris transkrip untuk instruksi AI: nomor segmen, waktu, lalu teks. */
export function formatSegmentsForPrompt(segments: Array<SegmentRef & { isUncertain?: boolean }>): string {
  return segments
    .map((s) => `[${s.seq}] (${formatTime(s.startMs)}) ${s.isUncertain ? "(ragu) " : ""}${s.text}`)
    .join("\n");
}
