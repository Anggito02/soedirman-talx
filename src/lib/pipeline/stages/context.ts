import type { WorkflowStep, WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { DeepgramTranscriber } from "@/lib/ai/deepgram";
import type { textGenerator } from "@/lib/ai/text";
import { WORKERS_AI_MODELS, type AiRunner } from "@/lib/ai/workers-ai";
import type { ChainParams } from "../chain";
import type { Job, PipelineState } from "../store";

/** Yang dibutuhkan setiap tahap pemrosesan rekaman (docs/PLAN.md bagian 8). Dibuat `RecordingPipeline`. */
export interface StageContext {
  env: Env;
  step: WorkflowStep;
  db: string;
  ownerId: string;
  recordingId: string;
  params: ChainParams;
  job: Job;
  state: PipelineState;
  ai: AiRunner;
  text: ReturnType<typeof textGenerator>;
  /** Memulai instance lanjutan dengan jatah permintaan yang segar (bagian 26). */
  handOff: (patch?: Partial<ChainParams>) => Promise<string>;
}

/** Langkah AI dicoba ulang dua kali dengan jeda bertambah sebelum rekaman ditandai gagal. */
export const AI_STEP: WorkflowStepConfig = {
  retries: { limit: 2, delay: "15 seconds", backoff: "exponential" },
  timeout: "10 minutes",
};
export const DB_STEP: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" } };
/**
 * Satu transkripsi atas seluruh rekaman (rekaman 4 jam butuh beberapa menit di Deepgram), dan langkah "summary" yang
 * memanggil model teks 2–4 kali, masing-masing bisa sampai 120 detik DeepSeek ditambah cadangan (bagian 37).
 */
export const LONG_AI_STEP: WorkflowStepConfig = { ...AI_STEP, timeout: "30 minutes" };

/** Pesan galat untuk pengguna; detail teknis tetap di log Workers. */
export class UserFacingError extends NonRetryableError {}

/** Bahasa yang tidak didukung Deepgram tetap memakai Whisper, tanpa label pembicara (bagian 19). */
const WHISPER_ONLY_LANGUAGES = new Set(["jv", "su"]);

/** Layanan transkripsi untuk rekaman ini: Deepgram bila kuncinya ada dan bahasanya didukung, selain itu Whisper. */
export function transcriptionChoice(env: Env, job: Job): { useDeepgram: boolean; model: string } {
  const useDeepgram = Boolean(env.DEEPGRAM_API_KEY) && !WHISPER_ONLY_LANGUAGES.has(job.languageHint ?? "");
  return { useDeepgram, model: useDeepgram ? DeepgramTranscriber.MODEL : WORKERS_AI_MODELS.transcribe };
}
