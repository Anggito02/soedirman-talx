import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { textGenerator } from "@/lib/ai/text";
import { aiRunner } from "@/lib/ai/workers-ai";
import {
  continuation,
  MAX_HOPS,
  nextInstanceId,
  nextSpeakerUnit,
  nextUnitBeforeSpeakers,
  waitsForSummaryRequest,
  type ChainParams,
} from "./chain";
import { hasFormat } from "./format";
import { splitIntoParts, type Part } from "./parts";
import { DB_STEP, UserFacingError, type StageContext } from "./stages/context";
import { extractParts } from "./stages/extract";
import { describeFailure } from "./stages/failure";
import { finishRecording } from "./stages/finish";
import { listSpeakersToSummarize, summarizeSpeakers } from "./stages/speakers";
import { buildSessionFormat, summarizeRecording } from "./stages/summary";
import { transcribe } from "./stages/transcribe";
import { loadExtractions, loadJob, loadPipelineState, loadSegments, updateRecording } from "./store";

/** Parameter instance; instance lanjutan membawa kemajuan rantai (docs/PLAN.md bagian 26). */
export type PipelineParams = ChainParams;

/**
 * Alur pemrosesan satu rekaman (docs/PLAN.md bagian 8, tahap 1 sampai 7), berantai (bagian 26): setiap instance
 * mengerjakan satu unit kecil lalu memulai instance lanjutan, supaya tidak melewati batas 50 permintaan keluar per
 * pemanggilan di paket gratis. Hasil setiap unit disimpan ke database, dan unit yang sudah selesai dilewati.
 *
 * Kelas ini hanya memilih unit berikutnya; pekerjaannya ada di `stages/`. Nama langkah (`step.do`) tidak boleh diubah
 * sembarangan: instance yang sedang berjalan saat deploy melanjutkan dari langkah yang namanya sudah tercatat.
 */
export class RecordingPipeline extends WorkflowEntrypoint<Env, PipelineParams> {
  async run(event: WorkflowEvent<PipelineParams>, step: WorkflowStep) {
    const params = event.payload;
    const { recordingId, ownerId } = params;
    const hop = params.hop ?? 0;
    const db = this.env.DATABASE_URL;
    try {
      if (hop >= MAX_HOPS) throw new UserFacingError("Pemrosesan rekaman ini terlalu panjang. Coba proses ulang.");
      await this.runUnit(event, step);
    } catch (cause) {
      const failure = describeFailure(cause);
      console.error("pemrosesan gagal", { recordingId, hop, error: failure.log });
      await step.do("tandai-gagal", DB_STEP, () =>
        updateRecording(db, ownerId, recordingId, { status: "failed", progress: null, error: failure.message }),
      );
      throw cause;
    }
  }

  /** Mencari unit yang belum selesai dan mengerjakannya. */
  private async runUnit(event: WorkflowEvent<PipelineParams>, step: WorkflowStep): Promise<void> {
    const params = event.payload;
    const { recordingId, ownerId } = params;
    const db = this.env.DATABASE_URL;
    const job = await step.do("siapkan", DB_STEP, async () => {
      const loaded = await loadJob(db, ownerId, recordingId);
      if (loaded.chunks.length === 0) throw new UserFacingError("Rekaman ini belum punya audio.");
      return loaded;
    });
    const state = await step.do("periksa-tahap", DB_STEP, () => loadPipelineState(db, ownerId, recordingId, job.mainBrainId));
    const ctx: StageContext = {
      env: this.env,
      step,
      db,
      ownerId,
      recordingId,
      params,
      job,
      state,
      ai: aiRunner(this.env.AI),
      text: textGenerator(this.env),
      handOff: (patch) => this.handOff(event, step, patch),
    };

    // Bagian transkrip dihitung ulang dari segmen (pasti sama selama transkrip tidak berubah).
    const parts: Part[] | null =
      state.segmentCount > 0 ? await step.do("potong-bagian", DB_STEP, async () => splitIntoParts(await loadSegments(db, ownerId, recordingId))) : null;
    const extracted = parts ? await step.do("baca-ekstraksi", DB_STEP, () => loadExtractions(db, ownerId, recordingId)) : [];
    const unit = nextUnitBeforeSpeakers({
      layout: job.layout,
      chunkSeqs: job.chunks.map((c) => c.seq),
      segmentCount: state.segmentCount,
      transcribedChunks: state.transcribedChunks,
      partCount: parts?.length ?? null,
      extractedParts: extracted.map((e) => e.partSeq),
      hasSummary: state.hasSummary,
      hasKhusus: state.hasKhusus,
      formatApplicable: hasFormat(job.sessionType),
      params,
    });

    // Titik henti "Transkrip siap" (docs/PLAN.md bagian 29): summary belum diminta, jadi tidak ada panggilan AI lagi.
    if (waitsForSummaryRequest(unit, { summaryRequested: job.summaryRequested, hasSummary: state.hasSummary })) {
      await step.do("transkrip-siap", DB_STEP, () =>
        updateRecording(db, ownerId, recordingId, { status: "transcribed", progress: null, error: null }),
      );
      return;
    }

    if (unit?.kind === "transcribe-stream" || unit?.kind === "transcribe-chunks") return transcribe(ctx, unit);
    if (unit?.kind === "extract" && parts) return extractParts(ctx, unit.partSeqs, parts, extracted);
    if (unit?.kind === "summary") return summarizeRecording(ctx);
    if (unit?.kind === "format") return buildSessionFormat(ctx);

    const speakerUnit = nextSpeakerUnit(await listSpeakersToSummarize(ctx), params);
    if (speakerUnit.kind === "speakers") return summarizeSpeakers(ctx, speakerUnit.speakers);
    return finishRecording(ctx);
  }

  /**
   * Memulai instance lanjutan; instance baru berjalan di pemanggilan baru dengan jatah permintaan yang segar. Id-nya
   * pasti per hop, jadi bila langkah ini diulang setelah instance sempat dibuat, instance itu dipakai lagi.
   */
  private handOff(event: WorkflowEvent<PipelineParams>, step: WorkflowStep, patch: Partial<PipelineParams> = {}): Promise<string> {
    const params = event.payload;
    return step.do("lanjutkan", DB_STEP, async () => {
      const id = nextInstanceId(params, event.instanceId);
      try {
        const next = await this.env.PIPELINE.create({ id, params: continuation(params, event.instanceId, patch) });
        return next.id;
      } catch (cause) {
        const existing = await this.env.PIPELINE.get(id).catch(() => null);
        if (existing) return existing.id;
        throw cause;
      }
    });
  }
}
