import type { JsonGenerator } from "@/lib/ai/types";
import { AiProviderError, WorkersAiEmbedder, WORKERS_AI_MODELS, type AiRunner } from "@/lib/ai/workers-ai";
import { connectionPrompt } from "@/lib/pipeline/prompts";
import { connectionCheckSchema } from "@/lib/pipeline/schemas";
import { logUsage } from "@/lib/pipeline/store";
import type { SuggestDeps } from "./suggest";

/**
 * Panggilan AI untuk saran koneksi (bagian 11 langkah 3): embedding rekaman lewat Workers AI, dan pemeriksaan kandidat
 * lewat model teks (`textGenerator`, bagian 37).
 */
export function aiSuggestDeps(ai: AiRunner, generator: JsonGenerator, databaseUrl: string, userId: string, recordingId: string): SuggestDeps {
  return {
    embed: (texts) => new WorkersAiEmbedder(ai).embed(texts),
    embedModel: WORKERS_AI_MODELS.embed,
    judge: async ({ recording, candidates }) => {
      const answer = await generator
        .generate({
          ...connectionPrompt({
            recording,
            candidates: candidates.map((c) => ({ brain: c.name, topic: c.topic, concept: c.concept, recording: c.recording })),
          }),
          schema: connectionCheckSchema,
          maxTokens: 700,
        })
        .catch((cause: unknown) => {
          // Balasan yang tidak dikenali tidak membaik dengan diulang; sesuai aturan "bila ragu, tidak terkait".
          if (cause instanceof AiProviderError && !cause.retryable) return null;
          throw cause;
        });
      if (!answer) return { saran: [] };
      await logUsage(databaseUrl, userId, { recordingId, stage: "saran-koneksi", model: answer.model, usage: answer.usage }).catch(
        (cause: unknown) => console.error("catat pemakaian saran-koneksi gagal", { recordingId, error: cause instanceof Error ? cause.name : "unknown" }),
      );
      return answer.data;
    },
  };
}
