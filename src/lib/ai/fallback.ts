import { DEEPSEEK_ACCOUNT_MESSAGE, DeepSeekAccountError, DeepSeekTruncatedError } from "./deepseek";
import type { JsonGenerator, JsonRequest, JsonResult } from "./types";
import { AiProviderError } from "./workers-ai";

/** Instruksi tambahan saat jawaban penyedia utama terpotong karena terlalu panjang (docs/PLAN.md bagian 43). */
export const SHORTER_INSTRUCTION =
  "PENTING: jawaban sebelumnya terpotong karena terlalu panjang. Tulis ulang seluruh jawaban jauh lebih ringkas, " +
  "kira-kira separuh panjangnya: kalimat lebih pendek dan butir lebih sedikit, tanpa membuang fakta terpenting. " +
  "Tetap balas dengan satu objek JSON yang utuh dengan bentuk yang sama.";

/**
 * Mencoba penyedia utama, lalu cadangan bila gagal (docs/PLAN.md bagian 37: DeepSeek, lalu Workers AI).
 *
 * Bila kunci utama salah atau saldonya habis, penyedia utama tidak dicoba lagi selama objek ini hidup (satu instance
 * Workflow atau satu permintaan), supaya tidak membuang permintaan keluar. Bila cadangan juga gagal setelah itu,
 * galatnya membawa `DEEPSEEK_ACCOUNT_MESSAGE` supaya pengguna tidak diberi tahu "jatah harian", padahal pemulihannya
 * menunggu pemilik.
 */
export class FallbackJsonGenerator implements JsonGenerator {
  private primaryDisabled = false;

  constructor(
    private readonly primary: JsonGenerator,
    private readonly fallback: JsonGenerator,
  ) {}

  async generate<T>(request: JsonRequest<T>): Promise<JsonResult<T>> {
    if (!this.primaryDisabled) {
      try {
        return await this.primary.generate(request);
      } catch (first) {
        let cause = first;
        // Terpotong: penyedia utama biasanya bisa menjawab bila diminta lebih ringkas, dan mutunya lebih baik
        // daripada cadangan. Dicoba sekali saja.
        if (cause instanceof DeepSeekTruncatedError) {
          console.error("[ai] jawaban terpotong, diminta ulang lebih ringkas", cause.model, cause.length);
          try {
            return await this.primary.generate({ ...request, system: `${request.system}\n\n${SHORTER_INSTRUCTION}` });
          } catch (second) {
            cause = second;
          }
        }
        if (cause instanceof DeepSeekAccountError) {
          this.primaryDisabled = true;
          console.error("[ai] kunci atau saldo DeepSeek bermasalah, memakai Workers AI", cause.status);
        } else {
          console.error("[ai] penyedia utama gagal, memakai cadangan", cause instanceof Error ? cause.message.slice(0, 200) : "unknown");
        }
      }
    }
    if (!this.primaryDisabled) return this.fallback.generate(request);
    try {
      return await this.fallback.generate(request);
    } catch (cause) {
      const model = cause instanceof AiProviderError ? cause.model : "cadangan";
      throw new AiProviderError(`${DEEPSEEK_ACCOUNT_MESSAGE}; cadangan juga gagal`, model, false, { cause });
    }
  }
}
