import { Buffer } from "node:buffer";
import { z } from "zod";
import { AiProviderError } from "./workers-ai";
import type { SpeechInput, SpeechResult, SpeechSynthesizer } from "./types";

/**
 * Suara rekap dengan Gemini TTS (docs/PLAN.md bagian 20). Endpoint Interactions mengembalikan WAV utuh
 * 24 kHz mono 16-bit dalam base64 (dicek 15 Nov 2026).
 */

export const GEMINI_TTS = { model: "gemini-3.8-flash-tts", voice: "Sulafat" } as const;

const responseSchema = z.object({
  steps: z.array(
    z.object({
      type: z.string(),
      content: z.array(z.object({ type: z.string(), data: z.string().optional() })).optional(),
    }),
  ),
  usage: z
    .object({ total_input_tokens: z.number().optional(), total_output_tokens: z.number().optional() })
    .optional(),
});

/** Dekode bawaan runtime; perulangan JS atas jutaan karakter terlalu boros CPU di Worker. */
export function base64ToBytes(base64: string): Uint8Array {
  const buffer = Buffer.from(base64, "base64");
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

/** Mengambil PCM dan laju sampel dari berkas WAV, melewati blok selain "fmt " dan "data". */
export function parseWav(wav: Uint8Array): { pcm: Uint8Array; sampleRate: number } {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (offset: number) => String.fromCharCode(...wav.subarray(offset, offset + 4));
  if (wav.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("bukan berkas WAV");
  let offset = 12;
  let sampleRate = 0;
  while (offset + 8 <= wav.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt ") sampleRate = view.getUint32(offset + 12, true);
    if (id === "data") {
      if (!sampleRate) throw new Error("WAV tanpa blok fmt");
      // Ukuran 0xFFFFFFFF berarti "sampai akhir berkas" pada keluaran yang dialirkan.
      const end = size === 0xffffffff ? wav.byteLength : Math.min(wav.byteLength, offset + 8 + size);
      return { pcm: wav.subarray(offset + 8, end), sampleRate };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error("WAV tanpa blok data");
}

export class GeminiSpeechSynthesizer implements SpeechSynthesizer {
  constructor(
    private readonly apiKey: string,
    private readonly options: { model?: string; fetcher?: typeof fetch; timeoutMs?: number } = {},
  ) {}

  async synthesize(input: SpeechInput): Promise<SpeechResult> {
    const model = this.options.model ?? GEMINI_TTS.model;
    const fetcher = this.options.fetcher ?? fetch;
    let response: Response;
    try {
      response = await fetcher("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: { "x-goog-api-key": this.apiKey, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          input: [
            {
              type: "user_input",
              content: [
                {
                  type: "text",
                  text: input.text,
                  ...(input.style ? { annotations: [{ type: "speech_metadata", style: input.style }] } : {}),
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: { speech_config: [{ voice: input.voice ?? GEMINI_TTS.voice }] },
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 180_000),
      });
    } catch (cause) {
      throw new AiProviderError("Panggilan ke Gemini TTS gagal", model, true, { cause });
    }
    if (!response.ok) {
      const retryable = response.status === 429 || response.status >= 500;
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      throw new AiProviderError(`Gemini TTS membalas ${response.status}: ${detail}`, model, retryable);
    }
    try {
      const parsed = responseSchema.parse(await response.json());
      const audio = parsed.steps
        .filter((step) => step.type === "model_output")
        .flatMap((step) => step.content ?? [])
        .find((c) => c.type === "audio" && c.data);
      if (!audio?.data) throw new Error("balasan tanpa audio");
      const { pcm, sampleRate } = parseWav(base64ToBytes(audio.data));
      return {
        pcm,
        sampleRate,
        usage: { inputTokens: parsed.usage?.total_input_tokens, outputTokens: parsed.usage?.total_output_tokens },
      };
    } catch (cause) {
      throw new AiProviderError("Keluaran Gemini TTS tidak sesuai bentuk yang diharapkan", model, false, { cause });
    }
  }
}
