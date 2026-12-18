import { z } from "zod";
import {
  transcriptSegmentSchema,
  type AiUsage,
  type Embedder,
  type JsonGenerator,
  type JsonRequest,
  type JsonResult,
  type SummarizeInput,
  type Summarizer,
  type TranscribeInput,
  type Transcriber,
  type Transcription,
} from "./types";

/**
 * Penyedia Cloudflare Workers AI.
 *
 * Transkripsi, summary, JSON, dan embedding sudah dijalankan terhadap layanan sungguhan
 * (docs/uji-teknis-2-transkripsi.md, docs/uji-teknis-4-summary.md). Keluaran selalu divalidasi
 * Zod sehingga perbedaan bentuk muncul sebagai galat yang jelas, bukan data rusak.
 */

/** Bagian binding `AI` yang kita pakai. */
export interface AiRunner {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

/**
 * Binding `AI` Cloudflare sebagai `AiRunner`. Tipe bawaan binding hanya menerima nama model yang dikenalnya, jadi
 * penyempitan dilakukan di satu tempat ini, dengan pemeriksaan bentuk saat berjalan (temuan LOW release-gate bagian 37).
 */
export function aiRunner(binding: unknown): AiRunner {
  if (typeof binding !== "object" || binding === null || !("run" in binding) || typeof binding.run !== "function") {
    throw new Error("Binding AI tidak tersedia");
  }
  const run = binding.run;
  // `async`: galat yang dilempar langsung oleh binding tetap menjadi penolakan promise (temuan LOW bagian 38).
  return { run: async (model, input) => run.call(binding, model, input) };
}

export const WORKERS_AI_MODELS = {
  transcribe: "@cf/openai/whisper-large-v3-turbo",
  /** Dipilih lewat uji teknis 4: paling setia pada sumber. */
  summarize: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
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

/** Galat Workers AI saat jatah harian akun habis (mis. "4006: you have used up your daily free allocation"). */
const QUOTA_EXHAUSTED = /\b4006\b|daily free allocation/i;
/** Pesan galat penyedia saat jatah habis; dikenali alur pemrosesan untuk memberi tahu pengguna. */
export const AI_QUOTA_MESSAGE = "Jatah harian Workers AI habis";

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
    // Penyebab dari penyedia (mis. kuota, batas ukuran, jaringan) hilang saat galat melewati langkah Workflow,
    // jadi dicatat di sini. Hanya pesan galatnya, tanpa isi instruksi.
    const detail = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
    console.error("[ai] panggilan gagal", model, detail.slice(0, 300));
    // Jatah harian habis: pesannya dibuat khas supaya tetap terbaca setelah melewati langkah Workflow.
    if (QUOTA_EXHAUSTED.test(detail)) throw new AiProviderError(AI_QUOTA_MESSAGE, model, false, { cause });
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
  // Boleh kosong: audio tanpa ucapan memang tidak menghasilkan segmen.
  segments: z.array(
    z.object({
      start: z.number(),
      end: z.number(),
      text: z.string(),
      avg_logprob: z.number().optional(),
      no_speech_prob: z.number().optional(),
    }),
  ),
  transcription_info: z.object({ duration: z.number().optional() }).optional(),
});

const segmentsSchema = z.array(
  transcriptSegmentSchema.refine((s) => s.endMs >= s.startMs, "endMs lebih kecil dari startMs"),
);

const usageSchema = z
  .object({
    neurons: z.number().optional(),
    prompt_tokens: z.number().optional(),
    completion_tokens: z.number().optional(),
  })
  .optional();

/** Model teks Workers AI membalas dalam bentuk chat completion (terbukti 13 Nov 2026). */
const textOutputSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().min(1) }) })).min(1),
  usage: usageSchema,
});

const embeddingOutputSchema = z.object({ data: z.array(z.array(z.number()).min(1)) });

/** Balasan tanpa `segments` ditolak: transkrip kosong karena galat tidak boleh terlihat seperti sukses. */
export function mapWhisperOutput(output: unknown): Transcription {
  const parsed = whisperOutputSchema.parse(output);
  const segments = parsed.segments
    .map((s) => ({
      startMs: Math.round(s.start * 1000),
      endMs: Math.round(s.end * 1000),
      text: s.text.trim(),
      avgLogprob: s.avg_logprob,
      noSpeechProb: s.no_speech_prob,
    }))
    .filter((s) => s.text.length > 0);
  const duration = parsed.transcription_info?.duration;
  return { segments: segmentsSchema.parse(segments), durationMs: duration ? Math.round(duration * 1000) : null };
}

export function mapTextOutput(output: unknown): string {
  return textOutputSchema.parse(output).choices[0].message.content.trim();
}

export function mapUsage(output: unknown): AiUsage {
  const parsed = z.object({ usage: usageSchema }).safeParse(output);
  const usage = parsed.success ? parsed.data.usage : undefined;
  return {
    neurons: usage?.neurons,
    inputTokens: usage?.prompt_tokens,
    outputTokens: usage?.completion_tokens,
  };
}

/**
 * Mengambil JSON dari balasan model, termasuk bila model membungkusnya dengan pagar ```json atau menambah teks
 * sesudahnya. Set uji 23 Nov 2026: gemma menulis satu objek lengkap lalu melanjutkan dengan teks lain, sehingga
 * seluruh balasan ditolak dan langkahnya harus diulang. Bentuknya tetap divalidasi Zod oleh pemanggil.
 */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error("balasan tidak berisi JSON");
  const candidate = body.slice(start);
  try {
    return JSON.parse(candidate);
  } catch (cause) {
    const end = firstValueEnd(candidate);
    if (end === null || end === candidate.length) throw cause;
    return JSON.parse(candidate.slice(0, end));
  }
}

/** Posisi akhir objek atau larik JSON pertama (kurung seimbang, isi string diabaikan); `null` bila tidak tertutup. */
function firstValueEnd(text: string): number | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return null;
}

/** Skema JSON untuk `response_format`, diturunkan dari skema Zod yang sama dengan validasinya. */
export function toResponseSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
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

  transcribe(input: TranscribeInput): Promise<Transcription> {
    return callModel(
      this.ai,
      this.model,
      {
        audio: { body: input.audio, contentType: input.contentType },
        // Melewati jeda panjang tanpa ucapan, yang sering memicu teks karangan.
        vad_filter: true,
        ...(input.languageHint ? { language: input.languageHint } : {}),
        ...(input.glossary?.length ? { initial_prompt: input.glossary.join(", ") } : {}),
      },
      mapWhisperOutput,
      // Potongan 5 menit; beri waktu lebih untuk antrean model.
      300_000,
    );
  }
}

export class WorkersAiJsonGenerator implements JsonGenerator {
  constructor(private readonly ai: AiRunner, private readonly model: string = WORKERS_AI_MODELS.summarize) {}

  generate<T>(request: JsonRequest<T>): Promise<JsonResult<T>> {
    return callModel(
      this.ai,
      this.model,
      {
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.prompt },
        ],
        max_tokens: request.maxTokens ?? 4000,
        // Tanpa response_format: memaksa skema JSON bersarang membuat gemma-sea-lion kehabisan waktu
        // (galat 3046, uji 14 Nov 2026). Bentuknya dijaga contoh di instruksi dan validasi Zod.
      },
      (output) => {
        const text = mapTextOutput(output);
        try {
          return { data: request.schema.parse(extractJson(text)), usage: mapUsage(output), model: this.model };
        } catch (cause) {
          // Hanya jenis dan lokasi galatnya, tanpa isi balasan model (bisa memuat isi rekaman).
          const issues = cause instanceof z.ZodError ? cause.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) : [String(cause).slice(0, 200)];
          console.error("[ai] keluaran tidak sesuai", this.model, issues.join(" | "), "| panjang:", text.length);
          throw cause;
        }
      },
      240_000,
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
