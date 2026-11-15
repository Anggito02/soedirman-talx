import { z } from "zod";
import { AiProviderError } from "./workers-ai";
import type { TranscribeInput, Transcriber, Transcription } from "./types";

/**
 * Transkripsi dengan Deepgram nova-3 lewat API Deepgram langsung, dengan pemisahan pembicara
 * (docs/PLAN.md bagian 19). Dipakai untuk bahasa Indonesia; Workers AI tidak menyediakan nova-3 untuk
 * bahasa Indonesia, dan Whisper tidak memisahkan pembicara.
 */

const utteranceSchema = z.object({
  start: z.number(),
  end: z.number(),
  transcript: z.string(),
  confidence: z.number(),
  speaker: z.number().int().nonnegative().optional(),
});

const responseSchema = z.object({
  metadata: z.object({ duration: z.number().optional() }).optional(),
  // Boleh kosong: audio tanpa ucapan tidak menghasilkan ujaran.
  results: z.object({ utterances: z.array(utteranceSchema) }),
});

export function mapDeepgramOutput(output: unknown): Transcription {
  const parsed = responseSchema.parse(output);
  const segments = parsed.results.utterances
    .map((u) => ({
      startMs: Math.round(u.start * 1000),
      endMs: Math.round(u.end * 1000),
      text: u.transcript.trim(),
      confidence: Math.min(1, Math.max(0, u.confidence)),
      speaker: u.speaker,
    }))
    .filter((s) => s.text.length > 0 && s.endMs >= s.startMs);
  const duration = parsed.metadata?.duration;
  return { segments, durationMs: duration ? Math.round(duration * 1000) : null };
}

export function deepgramUrl(languageHint?: string, optOutOfImprovement = false): string {
  const params = new URLSearchParams({
    model: "nova-3",
    diarize: "true",
    punctuate: "true",
    smart_format: "true",
    utterances: "true",
  });
  if (languageHint) params.set("language", languageHint);
  else params.set("detect_language", "true");
  // Keputusan 15 Nov 2026: selama uji coba boleh ikut program peningkatan model; wajib keluar sebelum
  // rekaman asli yang sensitif (docs/PLAN.md bagian 19).
  if (optOutOfImprovement) params.set("mip_opt_out", "true");
  return `https://api.deepgram.com/v1/listen?${params}`;
}

export class DeepgramTranscriber implements Transcriber {
  static readonly MODEL = "deepgram/nova-3";

  constructor(
    private readonly apiKey: string,
    private readonly options: { optOutOfImprovement?: boolean; timeoutMs?: number; fetcher?: typeof fetch } = {},
  ) {}

  async transcribe(input: TranscribeInput): Promise<Transcription> {
    const fetcher = this.options.fetcher ?? fetch;
    let response: Response;
    try {
      response = await fetcher(deepgramUrl(input.languageHint, this.options.optOutOfImprovement), {
        method: "POST",
        headers: { Authorization: `Token ${this.apiKey}`, "Content-Type": input.contentType },
        body: input.audio,
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 30 * 60_000),
      });
    } catch (cause) {
      throw new AiProviderError("Panggilan ke Deepgram gagal", DeepgramTranscriber.MODEL, true, { cause });
    }
    if (!response.ok) {
      // 4xx selain batas laju berarti permintaan kita yang salah; mengulang tidak membantu.
      const retryable = response.status === 429 || response.status >= 500;
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      throw new AiProviderError(`Deepgram membalas ${response.status}: ${detail}`, DeepgramTranscriber.MODEL, retryable);
    }
    try {
      return mapDeepgramOutput(await response.json());
    } catch (cause) {
      throw new AiProviderError("Keluaran Deepgram tidak sesuai bentuk yang diharapkan", DeepgramTranscriber.MODEL, false, {
        cause,
      });
    }
  }
}
