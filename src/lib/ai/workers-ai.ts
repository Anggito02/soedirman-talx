import { z } from "zod";
import type { Embedder, SummarizeInput, Summarizer, TranscribeInput, Transcriber, TranscriptSegment } from "./types";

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

const whisperOutputSchema = z.object({
  segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })).default([]),
});

/** Model teks Workers AI membalas dalam bentuk chat completion (terbukti 13 Nov 2026). */
const textOutputSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().min(1) }) })).min(1),
});

export function mapTextOutput(output: unknown): string {
  return textOutputSchema.parse(output).choices[0].message.content.trim();
}

const embeddingOutputSchema = z.object({ data: z.array(z.array(z.number())) });

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function mapWhisperSegments(output: unknown): TranscriptSegment[] {
  return whisperOutputSchema.parse(output).segments.map((s) => ({
    startMs: Math.round(s.start * 1000),
    endMs: Math.round(s.end * 1000),
    text: s.text.trim(),
  }));
}

export class WorkersAiTranscriber implements Transcriber {
  constructor(private readonly ai: AiRunner, private readonly model: string = WORKERS_AI_MODELS.transcribe) {}

  async transcribe(input: TranscribeInput): Promise<TranscriptSegment[]> {
    const output = await this.ai.run(this.model, {
      audio: toBase64(input.audio),
      ...(input.languageHint ? { language: input.languageHint } : {}),
      ...(input.glossary?.length ? { initial_prompt: input.glossary.join(", ") } : {}),
    });
    return mapWhisperSegments(output);
  }
}

export class WorkersAiSummarizer implements Summarizer {
  constructor(private readonly ai: AiRunner, private readonly model: string = WORKERS_AI_MODELS.summarize) {}

  async summarize(input: SummarizeInput): Promise<string> {
    const output = await this.ai.run(this.model, {
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.prompt },
      ],
    });
    return mapTextOutput(output);
  }
}

export class WorkersAiEmbedder implements Embedder {
  constructor(private readonly ai: AiRunner, private readonly model: string = WORKERS_AI_MODELS.embed) {}

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const output = await this.ai.run(this.model, { text: texts });
    return embeddingOutputSchema.parse(output).data;
  }
}
