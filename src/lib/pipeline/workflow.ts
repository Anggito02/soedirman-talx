import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import {
  WorkersAiJsonGenerator,
  WorkersAiTranscriber,
  WORKERS_AI_MODELS,
  type AiRunner,
} from "@/lib/ai/workers-ai";
import { formatSegmentsForPrompt, formatTime, placeChunkSegments, splitIntoParts, type Part } from "./parts";
import { cleanExtraction, cleanSummary, coverageGaps } from "./postprocess";
import { extractionPrompt, PROMPT_VERSION, qualityPrompt, summaryPrompt } from "./prompts";
import { extractionSchema, qualitySchema, summarySchema } from "./schemas";
import {
  loadExtractions,
  loadJob,
  loadSegments,
  logUsage,
  pruneExtractions,
  saveChunkSegments,
  saveExtraction,
  saveSummary,
  seqSet,
  updateRecording,
} from "./store";

export interface PipelineParams {
  recordingId: string;
  ownerId: string;
}

/** Langkah AI dicoba ulang dua kali dengan jeda bertambah sebelum rekaman ditandai gagal. */
const AI_STEP: WorkflowStepConfig = {
  retries: { limit: 2, delay: "15 seconds", backoff: "exponential" },
  timeout: "10 minutes",
};
const DB_STEP: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" } };

/** Pesan galat untuk pengguna; detail teknis tetap di log Workers. */
class UserFacingError extends NonRetryableError {}

/**
 * Alur pemrosesan satu rekaman (docs/PLAN.md bagian 8, tahap 1 sampai 7). Setiap langkah menyimpan
 * hasilnya ke database dan aman diulang, sehingga mencoba lagi melanjutkan dari langkah yang gagal.
 */
export class RecordingPipeline extends WorkflowEntrypoint<Env, PipelineParams> {
  async run(event: WorkflowEvent<PipelineParams>, step: WorkflowStep) {
    const { recordingId, ownerId } = event.payload;
    const db = this.env.DATABASE_URL;
    const ai = this.env.AI as unknown as AiRunner;
    try {
      const job = await step.do("siapkan", DB_STEP, async () => {
        const loaded = await loadJob(db, ownerId, recordingId);
        if (loaded.chunks.length === 0) throw new UserFacingError("Rekaman ini belum punya audio.");
        await updateRecording(db, ownerId, recordingId, {
          status: "transcribing",
          progress: "Mentranskripsi",
          error: null,
        });
        return loaded;
      });

      // Tahap 1: transkripsi per potongan.
      let durationMs = 0;
      for (const [i, chunk] of job.chunks.entries()) {
        const next = job.chunks[i + 1];
        const previous = job.chunks[i - 1];
        const result = await step.do(`transkripsi-${chunk.seq}`, AI_STEP, async () => {
          const object = await this.env.AUDIO.get(chunk.r2Key);
          if (!object) throw new UserFacingError("Audio rekaman tidak ditemukan di penyimpanan.");
          const transcription = await new WorkersAiTranscriber(ai).transcribe({
            audio: object.body,
            contentType: chunk.mimeType,
            languageHint: job.languageHint ?? undefined,
          });
          const placed = placeChunkSegments(chunk, next, transcription.segments, previous);
          await saveChunkSegments(db, ownerId, recordingId, chunk.seq, placed);
          await logUsage(db, ownerId, {
            recordingId,
            stage: "transkripsi",
            model: WORKERS_AI_MODELS.transcribe,
            audioMs: transcription.durationMs,
          });
          await updateRecording(db, ownerId, recordingId, {
            progress: `Mentranskripsi bagian ${i + 1} dari ${job.chunks.length}`,
          });
          return { durationMs: transcription.durationMs ?? 0 };
        });
        durationMs = Math.max(durationMs, chunk.startMs + result.durationMs);
      }

      // Tahap 3: memotong transkrip menjadi bagian.
      const parts: Part[] = await step.do("potong-bagian", DB_STEP, async () => {
        const segments = await loadSegments(db, ownerId, recordingId);
        if (segments.length === 0) {
          throw new UserFacingError("Tidak ada ucapan yang terdengar di rekaman ini.");
        }
        const split = splitIntoParts(segments);
        await pruneExtractions(db, ownerId, recordingId, split.length);
        await updateRecording(db, ownerId, recordingId, {
          status: "summarizing",
          progress: "Menyusun ringkasan",
          ...(job.durationMs ? {} : { durationMs: Math.max(durationMs, segments[segments.length - 1].endMs) }),
        });
        return split;
      });

      // Tahap 4: ekstraksi per bagian, dengan judul bagian sebelumnya sebagai konteks berjalan.
      const titles: string[] = [];
      for (const part of parts) {
        const title = await step.do(`ekstraksi-${part.partSeq}`, AI_STEP, async () => {
          const segments = await loadSegments(db, ownerId, recordingId, { fromSeq: part.fromSeq, toSeq: part.toSeq });
          const { system, prompt } = extractionPrompt({
            sessionType: job.sessionType,
            title: job.title,
            transcript: formatSegmentsForPrompt(segments),
            previousTitles: titles,
          });
          const result = await new WorkersAiJsonGenerator(ai).generate({ system, prompt, schema: extractionSchema });
          const data = cleanExtraction(result.data, seqSet(segments));
          await saveExtraction(db, ownerId, {
            recordingId,
            partSeq: part.partSeq,
            startMs: part.startMs,
            endMs: part.endMs,
            data,
            model: result.model,
          });
          await logUsage(db, ownerId, { recordingId, stage: "ekstraksi", model: result.model, usage: result.usage });
          await updateRecording(db, ownerId, recordingId, {
            progress: `Menyusun ringkasan: bagian ${part.partSeq + 1} dari ${parts.length}`,
          });
          return data.judul;
        });
        titles.push(title);
      }

      // Tahap 6 dan 7: summary, pemeriksaan mutu, dan satu kali tulis ulang bila perlu.
      await step.do("summary", AI_STEP, async () => {
        const [extracted, segments] = await Promise.all([
          loadExtractions(db, ownerId, recordingId),
          loadSegments(db, ownerId, recordingId),
        ]);
        const valid = seqSet(segments);
        const transcript = new Map(segments.map((s) => [s.seq, s.text]));
        const generator = new WorkersAiJsonGenerator(ai);
        const base = {
          sessionType: job.sessionType,
          title: job.title,
          durationText: formatTime(segments[segments.length - 1]?.endMs ?? 0),
          context: { summary: job.brainSummary },
          parts: extracted,
        };
        const first = await generator.generate({ ...summaryPrompt(base), schema: summarySchema, maxTokens: 6000 });
        await logUsage(db, ownerId, { recordingId, stage: "summary", model: first.model, usage: first.usage });
        let cleaned = cleanSummary(first.data, valid);

        const check = await generator.generate({
          ...qualityPrompt({ parts: extracted, summary: cleaned.layers, transcript }),
          schema: qualitySchema,
          maxTokens: 2000,
        });
        await logUsage(db, ownerId, { recordingId, stage: "periksa-mutu", model: check.model, usage: check.usage });
        let quality = check.data;
        // Masalah dari pemeriksa AI ditambah celah kelengkapan yang dihitung pasti.
        const serious = [
          ...quality.masalah.filter((m) => m.jenis !== "sulit_dipahami" || quality.skorMudahDipahami < 4),
          ...coverageGaps(extracted, cleaned.layers),
        ];
        let rewritten = false;
        if (serious.length > 0) {
          const second = await generator.generate({
            ...summaryPrompt({ ...base, feedback: serious }),
            schema: summarySchema,
            maxTokens: 6000,
          });
          await logUsage(db, ownerId, { recordingId, stage: "tulis-ulang", model: second.model, usage: second.usage });
          cleaned = cleanSummary(second.data, valid);
          rewritten = true;
          const recheck = await generator.generate({
            ...qualityPrompt({ parts: extracted, summary: cleaned.layers, transcript }),
            schema: qualitySchema,
            maxTokens: 2000,
          });
          await logUsage(db, ownerId, { recordingId, stage: "periksa-mutu", model: recheck.model, usage: recheck.usage });
          quality = { ...recheck.data, masalah: [...recheck.data.masalah, ...coverageGaps(extracted, cleaned.layers)] };
        }
        await saveSummary(db, ownerId, {
          recordingId,
          brainId: job.mainBrainId,
          layers: cleaned.layers,
          quality: { ...quality, dropped: cleaned.dropped, rewritten, promptVersion: PROMPT_VERSION },
          model: first.model,
        });
      });

      await step.do("selesai", DB_STEP, () =>
        updateRecording(db, ownerId, recordingId, { status: "done", progress: null, error: null }),
      );
    } catch (cause) {
      const message =
        cause instanceof UserFacingError ? cause.message : "Pemrosesan gagal. Coba lagi beberapa saat lagi.";
      await step.do("tandai-gagal", DB_STEP, () =>
        updateRecording(db, ownerId, recordingId, { status: "failed", progress: null, error: message }),
      );
      throw cause;
    }
  }
}
