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

/** Batas keyterm Deepgram: 500 token per permintaan; dipakai batas aman dengan perkiraan kasar 1 token per 3 huruf. */
export const MAX_KEYTERMS = 50;
const KEYTERM_TOKEN_BUDGET = 450;

/** Istilah glosarium yang dikirim sebagai `keyterm`: dirapikan, tanpa duplikat, dan muat dalam batas token. */
export function pickKeyterms(glossary: readonly string[] | undefined): string[] {
  const picked: string[] = [];
  const seen = new Set<string>();
  let budget = KEYTERM_TOKEN_BUDGET;
  for (const raw of glossary ?? []) {
    // Koma dan titik koma membuat Deepgram menganggapnya satu istilah harfiah (docs/PLAN.md bagian 43).
    const term = raw.replace(/[,;]/g, " ").replace(/\s+/g, " ").trim();
    const key = term.toLowerCase();
    if (!term || term.length > 60 || seen.has(key)) continue;
    const cost = Math.ceil(term.length / 3) + 1;
    if (cost > budget) continue;
    budget -= cost;
    seen.add(key);
    picked.push(term);
    if (picked.length >= MAX_KEYTERMS) break;
  }
  return picked;
}

export function deepgramUrl(languageHint?: string, optOutOfImprovement = true, keyterms: readonly string[] = []): string {
  const params = new URLSearchParams({
    model: "nova-3",
    diarize: "true",
    punctuate: "true",
    smart_format: "true",
    utterances: "true",
  });
  if (languageHint) params.set("language", languageHint);
  else params.set("detect_language", "true");
  // Keputusan 24 Nov 2026 (docs/PLAN.md bagian 19): audio tidak dipakai Deepgram untuk melatih modelnya.
  if (optOutOfImprovement) params.set("mip_opt_out", "true");
  // Istilah glosarium brain sebagai petunjuk ejaan nama dusun, lembaga, dan orang (docs/PLAN.md bagian 43).
  for (const term of pickKeyterms(keyterms)) params.append("keyterm", term);
  return `https://api.deepgram.com/v1/listen?${params}`;
}

/** Kunci salah, dicabut, atau saldo habis: mengulang tidak membantu sampai pemilik memperbaikinya. */
const DEEPGRAM_ACCOUNT_STATUSES = new Set([401, 402, 403]);

/** Deepgram menolak karena akun; alur pemrosesan beralih ke Whisper (docs/PLAN.md bagian 43). */
export class DeepgramAccountError extends AiProviderError {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`Deepgram menolak akun (${status}): ${detail}`, DeepgramTranscriber.MODEL, false);
    this.name = "DeepgramAccountError";
  }
}

export class DeepgramTranscriber implements Transcriber {
  static readonly MODEL = "deepgram/nova-3";

  constructor(
    private readonly apiKey: string,
    private readonly options: {
      optOutOfImprovement?: boolean;
      timeoutMs?: number;
      fetcher?: typeof fetch;
      /**
       * Kirim glosarium sebagai `keyterm`. Bawaan mati: di audio yang kurang jelas Deepgram menyisipkan istilah
       * glosarium di tempat kata lain, dan halusinasi summary naik (uji swarm 2, docs/PLAN.md bagian 43).
       */
      keyterms?: boolean;
    } = {},
  ) {}

  async transcribe(input: TranscribeInput): Promise<Transcription> {
    const fetcher = this.options.fetcher ?? fetch;
    let response: Response;
    try {
      response = await fetcher(deepgramUrl(
        input.languageHint,
        this.options.optOutOfImprovement ?? true,
        this.options.keyterms ? input.glossary : [],
      ), {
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
      if (DEEPGRAM_ACCOUNT_STATUSES.has(response.status)) throw new DeepgramAccountError(response.status, detail);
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
