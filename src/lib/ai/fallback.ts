import type { JsonGenerator, JsonRequest, JsonResult } from "./types";

/**
 * Mencoba penyedia utama, lalu cadangan bila gagal (docs/PLAN.md bagian 37: DeepSeek, lalu Workers AI). Galat
 * penyedia utama hanya dicatat namanya; bila cadangan juga gagal, galat cadanganlah yang dilempar.
 */
export class FallbackJsonGenerator implements JsonGenerator {
  constructor(
    private readonly primary: JsonGenerator,
    private readonly fallback: JsonGenerator,
  ) {}

  async generate<T>(request: JsonRequest<T>): Promise<JsonResult<T>> {
    try {
      return await this.primary.generate(request);
    } catch (cause) {
      console.error("[ai] penyedia utama gagal, memakai cadangan", cause instanceof Error ? cause.message.slice(0, 200) : "unknown");
      return this.fallback.generate(request);
    }
  }
}
