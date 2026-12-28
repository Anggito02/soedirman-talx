import { DeepSeekJsonGenerator, DeepSeekReasoner } from "./deepseek";
import { FallbackJsonGenerator } from "./fallback";
import type { JsonGenerator } from "./types";
import { aiRunner, WorkersAiJsonGenerator } from "./workers-ai";

/** Bagian env yang dibutuhkan pemilih model teks. */
export interface TextAiEnv {
  AI: unknown;
  DEEPSEEK_API_KEY?: string;
}

/**
 * Model teks untuk semua pekerjaan JSON (docs/PLAN.md bagian 37): DeepSeek bila kuncinya diisi, dengan Workers AI
 * sebagai cadangan; tanpa kunci langsung Workers AI.
 */
export function textGenerator(env: TextAiEnv): JsonGenerator {
  const workersAi = new WorkersAiJsonGenerator(aiRunner(env.AI));
  return env.DEEPSEEK_API_KEY ? new FallbackJsonGenerator(new DeepSeekJsonGenerator(env.DEEPSEEK_API_KEY), workersAi) : workersAi;
}

/** Model berpikir untuk analisis teks bebas (docs/PLAN.md bagian 43); `null` tanpa kunci DeepSeek. */
export function reasoner(env: TextAiEnv): DeepSeekReasoner | null {
  return env.DEEPSEEK_API_KEY ? new DeepSeekReasoner(env.DEEPSEEK_API_KEY) : null;
}
