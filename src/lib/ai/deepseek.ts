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
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 240_000),
      });
    } catch (cause) {
      console.error("[ai] panggilan gagal", model, cause instanceof Error ? `${cause.name}: ${cause.message}`.slice(0, 300) : "unknown");
      throw new AiProviderError(`Panggilan ke ${model} gagal`, model, true, { cause });
    }
    if (!response.ok) {
      // 402 = saldo habis, 401 = kunci salah: mengulang tidak membantu. 429 dan 5xx layak dicoba lagi.
      const retryable = response.status === 429 || response.status >= 500;
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      console.error("[ai] panggilan gagal", model, response.status, detail);
      throw new AiProviderError(`${model} membalas ${response.status}`, model, retryable);
    }
    let text = "";
    try {
      const output = mapDeepSeekOutput(await response.json());
      text = output.text;
      return { data: request.schema.parse(extractJson(text)), usage: output.usage, model };
    } catch (cause) {
      // Hanya jenis dan lokasi galatnya, tanpa isi balasan model (bisa memuat isi rekaman).
      const issues = cause instanceof z.ZodError ? cause.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) : [String(cause).slice(0, 200)];
      console.error("[ai] keluaran tidak sesuai", model, issues.join(" | "), "| panjang:", text.length);
      throw new AiProviderError(`Keluaran ${model} tidak sesuai bentuk yang diharapkan`, model, false, { cause });
    }
  }
}
