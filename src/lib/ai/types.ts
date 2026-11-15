import { z } from "zod";

/**
 * Antarmuka AI (docs/PLAN.md bagian 4). Kode di luar src/lib/ai hanya mengenal tipe di file ini,
 * sehingga penyedia bisa diganti lewat konfigurasi.
 */

export const transcriptSegmentSchema = z.object({
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  text: z.string(),
  /** Keyakinan model; makin rendah makin ragu. Dipakai untuk menandai bagian transkrip yang ragu. */
  avgLogprob: z.number().optional(),
  /** Peluang segmen ini sebenarnya bukan ucapan. */
  noSpeechProb: z.number().optional(),
  /** Keyakinan 0 sampai 1 dari penyedia yang memberikannya (Deepgram). */
  confidence: z.number().min(0).max(1).optional(),
  /** Nomor pembicara dari pemisahan pembicara, bila penyedianya mendukung. */
  speaker: z.number().int().nonnegative().optional(),
});
export type TranscriptSegment = z.infer<typeof transcriptSegmentSchema>;

export interface TranscribeInput {
  /** Audio dialirkan langsung (mis. dari R2) supaya Worker tidak perlu mengolahnya. */
  audio: ReadableStream<Uint8Array>;
  contentType: string;
  /** Kode bahasa (mis. "id", "jv", "su") bila pengguna mengisinya. */
  languageHint?: string;
  /** Istilah dari kamus brain, dipakai sebagai petunjuk ejaan. */
  glossary?: string[];
}

export interface Transcription {
  segments: TranscriptSegment[];
  /** Durasi audio menurut model, bila tersedia. */
  durationMs: number | null;
}

export interface Transcriber {
  transcribe(input: TranscribeInput): Promise<Transcription>;
}

/** Pemakaian satu panggilan AI, untuk usage_log. */
export interface AiUsage {
  neurons?: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface JsonRequest<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
}

export interface JsonResult<T> {
  data: T;
  usage: AiUsage;
  model: string;
}

/** Model teks yang membalas dalam JSON sesuai skema; keluarannya selalu divalidasi Zod. */
export interface JsonGenerator {
  generate<T>(request: JsonRequest<T>): Promise<JsonResult<T>>;
}

export interface SummarizeInput {
  system: string;
  prompt: string;
}

export interface Summarizer {
  summarize(input: SummarizeInput): Promise<string>;
}

export interface SpeechInput {
  /** Teks yang dibacakan persis apa adanya. */
  text: string;
  /** Arahan gaya baca dalam bahasa alami, mis. "santai, hangat, tempo sedang". */
  style?: string;
  voice?: string;
}

export interface SpeechResult {
  /** PCM 16-bit mono little-endian, tanpa kepala WAV. */
  pcm: Uint8Array;
  sampleRate: number;
  usage: AiUsage;
}

/** Pengubah teks menjadi suara (rekap suara, docs/PLAN.md bagian 20). */
export interface SpeechSynthesizer {
  synthesize(input: SpeechInput): Promise<SpeechResult>;
}

export interface Embedder {
  embed(texts: string[]): Promise<number[][]>;
}
