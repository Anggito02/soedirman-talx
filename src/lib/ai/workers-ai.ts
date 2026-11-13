import { z } from "zod";
import {
  transcriptSegmentSchema,
  type Embedder,
  type SummarizeInput,
  type Summarizer,
  type TranscribeInput,
  type Transcriber,
  type TranscriptSegment,
} from "./types";

/**
 * Penyedia Cloudflare Workers AI.
 *
 * Summary dan embedding sudah dijalankan terhadap layanan sungguhan. Transkripsi belum:
 * bentuknya mengikuti dokumentasi dan dibuktikan di uji teknis 2 (docs/PLAN.md bagian 14).
 * Keluaran selalu divalidasi Zod sehingga perbedaan bentuk muncul sebagai galat yang
 * jelas, bukan data rusak.
 */

/** Bagian binding `AI` yang kita pakai. */
export interface AiRunner {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export const WORKERS_AI_MODELS = {
  transcribe: "@cf/openai/whisper-large-v3-turbo",
  summarize: "@cf/openai/gpt-oss-120b",
  embed: "@cf/baai/bge-m3",
} as const;

const DEFAULT_TIMEOUT_MS = 120_000;

/**
 * Satu jenis galat untuk semua kegagalan penyedia AI.
 * `retryable` benar bila panggilan gagal atau kehabisan waktu (layak dicoba ulang),
 * salah bila penyedia membalas tetapi isinya tidak sesuai bentuk yang diharapkan.
 */
export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly model: string,
    readonly retryable: boolean,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AiProviderError";
  }
}

/** Memanggil model dengan batas waktu, lalu memetakan keluarannya lewat `map`. */
export async function callModel<T>(
  ai: AiRunner,
  model: string,
  input: Record<string, unknown>,
  map: (output: unknown) => T,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  let output: unknown;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    output = await Promise.race([
      ai.run(model, input),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`tidak ada balasan dalam ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
  } catch (cause) {
    throw new AiProviderError(`Panggilan ke ${model} gagal`, model, true, { cause });
  } finally {
    clearTimeout(timer);
  }
  try {
    return map(output);
  } catch (cause) {
    throw new AiProviderError(`Keluaran ${model} tidak sesuai bentuk yang diharapkan`, model, false, { cause });
  }
}

const whisperOutputSchema = z.object({
  segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })),
});

const segmentsSchema = z.array(
  transcriptSegmentSchema.refine((s) => s.endMs >= s.startMs, "endMs lebih kecil dari startMs"),
);

/** Model teks Workers AI membalas dalam bentuk chat completion (terbukti 13 Nov 2026). */
const textOutputSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().min(1) }) })).min(1),
});

const embeddingOutputSchema = z.object({ data: z.array(z.array(z.number()).min(1)) });

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/** Balasan tanpa `segments` ditolak: transkrip kosong tidak boleh terlihat seperti sukses. */
export function mapWhisperSegments(output: unknown): TranscriptSegment[] {
  const segments = whisperOutputSchema.parse(output).segments.map((s) => ({
    startMs: Math.round(s.start * 1000),
    endMs: Math.round(s.end * 1000),
    text: s.text.trim(),
  }));
  return segmentsSchema.parse(segments);
}

export function mapTextOutput(output: unknown): string {
  return textOutputSchema.parse(output).choices[0].message.content.trim();
}

/** Menolak balasan yang jumlah atau dimensi vektornya tidak cocok dengan teks yang dikirim. */
export function mapEmbeddings(output: unknown, expectedCount: number): number[][] {
  const { data } = embeddingOutputSchema.parse(output);
  if (data.length !== expectedCount) {
    throw new Error(`jumlah vektor ${data.length}, seharusnya ${expectedCount}`);
  }
  if (data.some((v) => v.length !== data[0].length)) {
    throw new Error("dimensi vektor tidak seragam");
  }
  return data;
}

export class WorkersAiTranscriber implements Transcriber {
  constructor(private readonly ai: AiRunner, private readonly model: string = WORKERS_AI_MODELS.transcribe) {}

  transcribe(input: TranscribeInput): Promise<TranscriptSegment[]> {
    return callModel(
      this.ai,
      this.model,
      {
        audio: toBase64(input.audio),
        ...(input.languageHint ? { language: input.languageHint } : {}),
        ...(input.glossary?.length ? { initial_prompt: input.glossary.join(", ") } : {}),
      },
      mapWhisperSegments,
    );
  }
}

export class WorkersAiSummarizer implements Summarizer {
  constructor(private readonly ai: AiRunner, private readonly model: string = WORKERS_AI_MODELS.summarize) {}

  summarize(input: SummarizeInput): Promise<string> {
    return callModel(
      this.ai,
      this.model,
      {
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.prompt },
        ],
      },
      mapTextOutput,
    );
  }
}

export class WorkersAiEmbedder implements Embedder {
  constructor(private readonly ai: AiRunner, private readonly model: string = WORKERS_AI_MODELS.embed) {}

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    return callModel(this.ai, this.model, { text: texts }, (output) => mapEmbeddings(output, texts.length));
  }
}
