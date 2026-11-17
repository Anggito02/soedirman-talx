import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { AiProviderError, WorkersAiJsonGenerator, type AiRunner } from "@/lib/ai/workers-ai";
import { loadBrainSource, saveBrainSummary, updateBrainSummary } from "./brain-store";
import { cleanBrainSummary } from "./postprocess";
import { brainSummaryPrompt } from "./prompts";
import { brainSummarySchema } from "./schemas";
import { logUsage } from "./store";

export interface BrainParams {
  brainId: string;
  ownerId: string;
}

const AI_STEP: WorkflowStepConfig = {
  retries: { limit: 2, delay: "15 seconds", backoff: "exponential" },
  timeout: "10 minutes",
};
const DB_STEP: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" } };

class UserFacingError extends NonRetryableError {}

/**
 * Summary tingkat brain: menggabungkan summary rekaman-rekaman di sebuah brain menjadi satu summary dan satu
 * peta, lalu memperbarui konteks brain (docs/PLAN.md bagian 8 tahap 8 dan bagian 14, Fase 2).
 * Dijalankan saat pengguna menekan tombol, tidak otomatis.
 */
export class BrainPipeline extends WorkflowEntrypoint<Env, BrainParams> {
  async run(event: WorkflowEvent<BrainParams>, step: WorkflowStep) {
    const { brainId, ownerId } = event.payload;
    const db = this.env.DATABASE_URL;
    const ai = this.env.AI as unknown as AiRunner;
    try {
      await step.do("susun", AI_STEP, async () => {
        const source = await loadBrainSource(db, ownerId, brainId);
        if (!source) throw new UserFacingError("Brain tidak ditemukan.");
        if (source.recordings.length === 0) {
          throw new UserFacingError("Belum ada rekaman yang selesai diproses di brain ini.");
        }
        const result = await new WorkersAiJsonGenerator(ai)
          .generate({
            ...brainSummaryPrompt(source),
            schema: brainSummarySchema,
            maxTokens: 6000,
          })
          .catch((cause: unknown) => {
            // Bentuk keluaran yang salah tidak membaik dengan mengulang persis yang sama; gagal lebih cepat.
            if (cause instanceof AiProviderError && !cause.retryable) {
              throw new UserFacingError("Model menyusun ringkasan dalam bentuk yang tidak dikenali. Coba lagi.");
            }
            throw cause;
          });
        await logUsage(db, ownerId, { recordingId: null, stage: "brain", model: result.model, usage: result.usage });
        const layers = cleanBrainSummary(result.data, source.recordings.length);
        if (layers.poinKunci.length === 0 && layers.tema.length === 0) {
          throw new UserFacingError("Hasil summary brain tidak merujuk rekaman mana pun. Coba lagi.");
        }
        await saveBrainSummary(db, ownerId, brainId, {
          layers,
          recordingIds: source.recordings.map((r) => r.id),
          sourceAt: source.sourceAt,
          model: result.model,
        });
      });
    } catch (cause) {
      const message =
        cause instanceof UserFacingError ? cause.message : "Summary brain gagal disusun. Coba lagi beberapa saat lagi.";
      await step.do("tandai-gagal", DB_STEP, () => updateBrainSummary(db, ownerId, brainId, { status: "failed", error: message }));
      throw cause;
    }
  }
}
