import { z } from "zod";
import type { AiRunner } from "./workers-ai";

/**
 * `AiRunner` lewat REST API Cloudflare, untuk skrip di luar aplikasi (set uji, docs/PLAN.md bagian 24). Di aplikasi
 * dipakai binding `AI`. Token hanya dibaca dari lingkungan pemanggil dan tidak pernah dicetak.
 */

const responseSchema = z.object({
  success: z.boolean(),
  result: z.unknown().optional(),
  errors: z.array(z.object({ message: z.string() })).default([]),
});

/** Nama model Workers AI, mis. "@cf/aisingapore/gemma-sea-lion-v4-27b-it". */
const MODEL_NAME = /^@[\w-]+\/\w[\w.-]*(\/\w[\w.-]*)?$/;

export class RestAiRunner implements AiRunner {
  constructor(
    private readonly accountId: string,
    private readonly apiToken: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async run(model: string, input: Record<string, unknown>): Promise<unknown> {
    // Nama model masuk ke jalur URL apa adanya (mengandung "/"), jadi bentuknya dibatasi.
    if (!MODEL_NAME.test(model)) throw new Error(`Nama model tidak sah: ${model}`);
    const response = await this.fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.accountId)}/ai/run/${model}`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${this.apiToken}`, "content-type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    const body = responseSchema.safeParse(await response.json().catch(() => null));
    if (!response.ok || !body.success || !body.data.success) {
      const detail = body.success ? body.data.errors.map((e) => e.message).join("; ") : "balasan tidak dikenali";
      throw new Error(`Workers AI REST ${response.status}: ${detail}`);
    }
    return body.data.result;
  }
}
