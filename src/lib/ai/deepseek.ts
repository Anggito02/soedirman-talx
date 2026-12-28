import { z } from "zod";
import type { AiUsage, JsonGenerator, JsonRequest, JsonResult } from "./types";
import { AiProviderError, extractJson } from "./workers-ai";

/**
 * Model teks DeepSeek lewat API-nya langsung (docs/PLAN.md bagian 37). Dipakai untuk semua pekerjaan teks bila
 * `DEEPSEEK_API_KEY` diisi; Workers AI menjadi cadangannya (`FallbackJsonGenerator`). Keluaran tetap divalidasi Zod.
 */

export const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
export const DEEPSEEK_MODEL = "deepseek-chat";

const responseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }), finish_reason: z.string().nullish() })).min(1),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() }).optional(),
});

export function mapDeepSeekOutput(output: unknown): { text: string; usage: AiUsage; finishReason: string | null } {
  const parsed = responseSchema.parse(output);
  return {
    text: parsed.choices[0].message.content.trim(),
    usage: { inputTokens: parsed.usage?.prompt_tokens, outputTokens: parsed.usage?.completion_tokens },
    finishReason: parsed.choices[0].finish_reason ?? null,
  };
}

/** Pesan galat saat kunci DeepSeek salah atau saldonya habis; dikenali `FallbackJsonGenerator` dan alur pemrosesan. */
export const DEEPSEEK_ACCOUNT_MESSAGE = "Kunci atau saldo DeepSeek bermasalah";

/** Kunci salah (401) atau saldo habis (402): mengulang tidak membantu sampai pemilik memperbaikinya. */
export class DeepSeekAccountError extends AiProviderError {
  constructor(readonly status: number) {
    super(`${DEEPSEEK_ACCOUNT_MESSAGE} (${status})`, DeepSeekJsonGenerator.MODEL, false);
    this.name = "DeepSeekAccountError";
  }
}

/**
 * Jawaban terpotong di batas `max_tokens` (`finish_reason` = `length`), sehingga JSON-nya tidak utuh.
 * `FallbackJsonGenerator` meminta ulang dengan instruksi lebih ringkas sebelum beralih ke cadangan (bagian 43).
 */
export class DeepSeekTruncatedError extends AiProviderError {
  constructor(readonly length: number, options?: { cause?: unknown }) {
    super(`Keluaran ${DeepSeekJsonGenerator.MODEL} terpotong`, DeepSeekJsonGenerator.MODEL, false, options);
    this.name = "DeepSeekTruncatedError";
  }
}

export class DeepSeekJsonGenerator implements JsonGenerator {
  static readonly MODEL = `deepseek/${DEEPSEEK_MODEL}`;

  constructor(
    private readonly apiKey: string,
    private readonly options: { timeoutMs?: number; fetcher?: typeof fetch } = {},
  ) {}

  async generate<T>(request: JsonRequest<T>): Promise<JsonResult<T>> {
    const model = DeepSeekJsonGenerator.MODEL;
    const fetcher = this.options.fetcher ?? fetch;
    let response: Response;
    let output: unknown;
    try {
      response = await fetcher(DEEPSEEK_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: DEEPSEEK_MODEL,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.prompt },
          ],
          max_tokens: request.maxTokens ?? 4000,
          // Mode JSON: balasan dijamin JSON yang sah. Bentuknya dijaga contoh di instruksi dan validasi Zod.
          response_format: { type: "json_object" },
          stream: false,
        }),
        // 120 detik: cadangan Workers AI masih muat dalam batas langkah Workflow (docs/PLAN.md bagian 37).
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 120_000),
      });
      if (response.ok) output = await response.json();
    } catch (cause) {
      // Jaringan putus atau batas waktu habis, termasuk saat isi balasan dibaca: layak dicoba ulang.
      console.error("[ai] panggilan gagal", model, cause instanceof Error ? cause.name : "unknown");
      throw new AiProviderError(`Panggilan ke ${model} gagal`, model, true, { cause });
    }
    if (!response.ok) {
      // Hanya status dan jenis galat, tanpa teks balasan (bisa mengutip isi permintaan).
      const kind = await response
        .json()
        .then((body: unknown) => z.object({ error: z.object({ type: z.string().optional() }) }).safeParse(body).data?.error.type)
        .catch(() => undefined);
      console.error("[ai] panggilan gagal", model, response.status, kind ?? "");
      if (response.status === 401 || response.status === 402) throw new DeepSeekAccountError(response.status);
      // 429 dan 5xx layak dicoba lagi; 4xx lain berarti permintaan kita yang salah.
      throw new AiProviderError(`${model} membalas ${response.status}`, model, response.status === 429 || response.status >= 500);
    }
    let length = 0;
    let finishReason: string | null = null;
    try {
      const mapped = mapDeepSeekOutput(output);
      length = mapped.text.length;
      finishReason = mapped.finishReason;
      return { data: request.schema.parse(extractJson(mapped.text)), usage: mapped.usage, model };
    } catch (cause) {
      // Hanya lokasi dan kode galat, tanpa pesan (pesan JSON.parse atau enum Zod bisa memuat potongan balasan).
      const issues = cause instanceof z.ZodError ? cause.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.code}`) : [cause instanceof Error ? cause.name : "unknown"];
      console.error("[ai] keluaran tidak sesuai", model, issues.join(" | "), "| panjang:", length, "| selesai:", finishReason ?? "-");
      if (finishReason === "length") throw new DeepSeekTruncatedError(length, { cause });
      throw new AiProviderError(`Keluaran ${model} tidak sesuai bentuk yang diharapkan`, model, false, { cause });
    }
  }
}

export const DEEPSEEK_REASONER_MODEL = "deepseek-reasoner";

/**
 * Mode berpikir DeepSeek untuk analisis yang hasilnya teks bebas, bukan JSON (docs/PLAN.md bagian 43): dipakai langkah
 * analisis summary brain sebelum penulisan. Galatnya sama dengan `DeepSeekJsonGenerator`.
 */
export class DeepSeekReasoner {
  static readonly MODEL = `deepseek/${DEEPSEEK_REASONER_MODEL}`;

  constructor(
    private readonly apiKey: string,
    private readonly options: { timeoutMs?: number; fetcher?: typeof fetch } = {},
  ) {}

  async generateText(request: { system: string; prompt: string; maxTokens?: number }): Promise<{ text: string; usage: AiUsage; model: string }> {
    const model = DeepSeekReasoner.MODEL;
    const fetcher = this.options.fetcher ?? fetch;
    let response: Response;
    let output: unknown;
    try {
      response = await fetcher(DEEPSEEK_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: DEEPSEEK_REASONER_MODEL,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.prompt },
          ],
          // Batas ini mencakup rantai berpikirnya, jadi dibuat longgar.
          max_tokens: request.maxTokens ?? 16_000,
          stream: false,
        }),
        // 15 menit: berpikir dengan 32K token bisa melewati 5 menit; langkah Workflow-nya berbatas 30 menit (bagian 43).
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 900_000),
      });
      if (response.ok) output = await response.json();
    } catch (cause) {
      console.error("[ai] panggilan gagal", model, cause instanceof Error ? cause.name : "unknown");
      throw new AiProviderError(`Panggilan ke ${model} gagal`, model, true, { cause });
    }
    if (!response.ok) {
      console.error("[ai] panggilan gagal", model, response.status);
      if (response.status === 401 || response.status === 402) throw new DeepSeekAccountError(response.status);
      throw new AiProviderError(`${model} membalas ${response.status}`, model, response.status === 429 || response.status >= 500);
    }
    const mapped = (() => {
      try {
        return mapDeepSeekOutput(output);
      } catch (cause) {
        throw new AiProviderError(`Keluaran ${model} tidak sesuai bentuk yang diharapkan`, model, false, { cause });
      }
    })();
    if (!mapped.text) throw new AiProviderError(`Keluaran ${model} kosong`, model, mapped.finishReason !== "length");
    return { text: mapped.text, usage: mapped.usage, model };
  }
}
