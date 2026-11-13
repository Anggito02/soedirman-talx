import { z } from "zod";

/**
 * Empat antarmuka AI (docs/PLAN.md bagian 4). Kode di luar src/lib/ai hanya
 * mengenal tipe di file ini, sehingga penyedia bisa diganti lewat konfigurasi.
 */

export const transcriptSegmentSchema = z.object({
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  text: z.string(),
});
export type TranscriptSegment = z.infer<typeof transcriptSegmentSchema>;

export interface TranscribeInput {
  audio: Uint8Array;
  /** Kode bahasa (mis. "id", "jv", "su") bila pengguna mengisinya. */
  languageHint?: string;
  /** Istilah dari kamus brain, dipakai sebagai petunjuk ejaan. */
  glossary?: string[];
}

export interface Transcriber {
  transcribe(input: TranscribeInput): Promise<TranscriptSegment[]>;
}

/** Rujukan ke transkrip. Setiap butir hasil AI wajib punya minimal satu. */
const evidenceSchema = z.array(z.number().int().nonnegative()).min(1);

/** Hasil ekstraksi satu segmen topik (tahap 4 di docs/PLAN.md bagian 8). */
export const extractionSchema = z.object({
  keyPoints: z.array(z.object({ text: z.string().min(1), evidence: evidenceSchema })),
  concepts: z.array(
    z.object({ name: z.string().min(1), definition: z.string().min(1), evidence: evidenceSchema }),
  ),
  relations: z.array(
    z.object({
      source: z.string().min(1),
      target: z.string().min(1),
      label: z.string().min(1),
      evidence: evidenceSchema,
    }),
  ),
  quotes: z.array(z.object({ text: z.string().min(1), evidence: evidenceSchema })),
  followUps: z.array(
    z.object({
      kind: z.enum(["decision", "task", "open_question"]),
      text: z.string().min(1),
      evidence: evidenceSchema,
    }),
  ),
});
export type Extraction = z.infer<typeof extractionSchema>;

export interface ExtractInput {
  /** Segmen transkrip satu topik; indeks array dipakai sebagai nomor rujukan. */
  segments: TranscriptSegment[];
  /** Ringkasan singkat topik-topik sebelumnya dalam rekaman yang sama. */
  runningSummary?: string;
}

export interface Extractor {
  extract(input: ExtractInput): Promise<Extraction>;
}

export interface SummarizeInput {
  system: string;
  prompt: string;
}

export interface Summarizer {
  summarize(input: SummarizeInput): Promise<string>;
}

export interface Embedder {
  embed(texts: string[]): Promise<number[][]>;
}
