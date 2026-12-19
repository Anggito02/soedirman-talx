import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { DeepgramTranscriber } from "@/lib/ai/deepgram";
import { aiSuggestDeps } from "@/lib/connections/ai";
import { DEEPSEEK_ACCOUNT_MESSAGE } from "@/lib/ai/deepseek";
import { textGenerator } from "@/lib/ai/text";
import { forgetOwnEmbedding } from "@/lib/connections/store";
import { suggestConnections } from "@/lib/connections/suggest";
import type { Transcriber } from "@/lib/ai/types";
import {
  WorkersAiTranscriber,
  WORKERS_AI_MODELS,
  AI_QUOTA_MESSAGE,
  aiRunner,
} from "@/lib/ai/workers-ai";
import {
  countWords,
  formatSegmentsForPrompt,
  formatTime,
  placeChunkSegments,
  placeStreamSegments,
  speakerLabel,
  splitIntoParts,
  type Part,
} from "./parts";
import { buildKhusus, hasFormat, saveKhusus } from "./format";
import {
  BRAINS_PER_HOP,
  continuation,
  MAX_HOPS,
  nextInstanceId,
  nextSpeakerUnit,
  nextUnitBeforeSpeakers,
  RESUMMARY_DONE,
  waitsForSummaryRequest,
  type ChainParams,
} from "./chain";
import { cleanExtraction, cleanSpeakerSummary } from "./postprocess";
import { summarizeWithCheck } from "./summarize";
import { baseSummaryContext } from "./summary-context";
import { extractionPrompt, PROMPT_VERSION, speakerPrompt } from "./prompts";
import { extractionSchema, speakerSummarySchema } from "./schemas";
import { startBrainVersion } from "@/lib/brains/versions";
import {
  collectiveBrainsToBuild,
  loadExtractions,
  loadJob,
  loadPipelineState,
  loadSummaryLayers,
  loadSegments,
  loadSegmentSeqs,
  loadSpeakers,
  logUsage,
  pruneExtractions,
  compactSpeakers,
  recordSpeakers,
  replaceTranscript,
  saveChunkSegments,
  saveExtraction,
  saveSpeakerSummary,
  saveSummary,
  seqSet,
  setTranscriber,
  updateRecording,
  type Job,
} from "./store";

/** Parameter instance; instance lanjutan membawa kemajuan rantai (docs/PLAN.md bagian 26). */
export type PipelineParams = ChainParams;

/** Langkah AI dicoba ulang dua kali dengan jeda bertambah sebelum rekaman ditandai gagal. */
const AI_STEP: WorkflowStepConfig = {
  retries: { limit: 2, delay: "15 seconds", backoff: "exponential" },
  timeout: "10 minutes",
};
const DB_STEP: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" } };
/**
 * Satu transkripsi atas seluruh rekaman (rekaman 4 jam butuh beberapa menit di Deepgram), dan langkah "summary" yang
 * memanggil model teks 2–4 kali, masing-masing bisa sampai 120 detik DeepSeek ditambah cadangan (bagian 37).
 */
const LONG_AI_STEP: WorkflowStepConfig = { ...AI_STEP, timeout: "30 minutes" };

/** Bahasa yang tidak didukung Deepgram tetap memakai Whisper, tanpa label pembicara (bagian 19). */
const WHISPER_ONLY_LANGUAGES = new Set(["jv", "su"]);
/** Potongan standalone yang ditranskripsi bersamaan, dan jatah nomor pembicara per potongan. */
const TRANSCRIBE_CONCURRENCY = 4;
const SPEAKER_STRIDE = 100;
/** Batas pembicara yang dirangkum per rekaman. */
const MAX_SUMMARIZED_SPEAKERS = 8;
/** Pembicara yang ucapannya sesedikit ini tidak dirangkum tersendiri. */
const MIN_SPEAKER_WORDS = 25;
/** Ucapan satu pembicara dipotong sepanjang ini sebelum dirangkum, supaya instruksi tidak terlalu panjang. */
const MAX_SPEAKER_WORDS = 7_000;

/** Pesan galat untuk pengguna; detail teknis tetap di log Workers. */
class UserFacingError extends NonRetryableError {}

/** Seluruh potongan sebagai satu aliran, tanpa memuat audio ke memori Worker. */
function concatenatedAudio(
  bucket: R2Bucket,
  chunks: Job["chunks"],
): { stream: ReadableStream<Uint8Array>; done: Promise<void> } {
  const total = chunks.reduce((sum, c) => sum + c.sizeBytes, 0);
  const { readable, writable } = new FixedLengthStream(total);
  const done = (async () => {
    try {
      for (const chunk of chunks) {
        const object = await bucket.get(chunk.r2Key);
        if (!object) throw new UserFacingError("Audio rekaman tidak ditemukan di penyimpanan.");
        await object.body.pipeTo(writable, { preventClose: true });
      }
      await writable.close();
    } catch (cause) {
      await writable.abort(cause).catch(() => {});
      throw cause;
    }
  })();
  return { stream: readable as ReadableStream<Uint8Array>, done };
}

/**
 * Alur pemrosesan satu rekaman (docs/PLAN.md bagian 8, tahap 1 sampai 7), berantai (bagian 26): setiap instance
 * mengerjakan satu unit kecil lalu memulai instance lanjutan, supaya tidak melewati batas 50 permintaan keluar per
 * pemanggilan di paket gratis. Hasil setiap unit disimpan ke database, dan unit yang sudah selesai dilewati.
 */
export class RecordingPipeline extends WorkflowEntrypoint<Env, PipelineParams> {
  async run(event: WorkflowEvent<PipelineParams>, step: WorkflowStep) {
    const params = event.payload;
    const { recordingId, ownerId } = params;
    const hop = params.hop ?? 0;
    const db = this.env.DATABASE_URL;
    const ai = aiRunner(this.env.AI);
    const text = textGenerator(this.env);
    /**
     * Memulai instance lanjutan; instance baru berjalan di pemanggilan baru dengan jatah permintaan yang segar. Id-nya
     * pasti per hop, jadi bila langkah ini diulang setelah instance sempat dibuat, instance itu dipakai lagi.
     */
    const handOff = (patch: Partial<PipelineParams> = {}) =>
      step.do("lanjutkan", DB_STEP, async () => {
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
    try {
      if (hop >= MAX_HOPS) throw new UserFacingError("Pemrosesan rekaman ini terlalu panjang. Coba proses ulang.");
      const job = await step.do("siapkan", DB_STEP, async () => {
        const loaded = await loadJob(db, ownerId, recordingId);
        if (loaded.chunks.length === 0) throw new UserFacingError("Rekaman ini belum punya audio.");
        return loaded;
      });
      const state = await step.do("periksa-tahap", DB_STEP, () => loadPipelineState(db, ownerId, recordingId, job.mainBrainId));
      const useDeepgram = Boolean(this.env.DEEPGRAM_API_KEY) && !WHISPER_ONLY_LANGUAGES.has(job.languageHint ?? "");
      const deepgram = () => new DeepgramTranscriber(this.env.DEEPGRAM_API_KEY);
      const model = useDeepgram ? DeepgramTranscriber.MODEL : WORKERS_AI_MODELS.transcribe;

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

      // Tahap 1: transkripsi. Deepgram memisahkan pembicara; Whisper untuk bahasa Jawa dan Sunda.
      if (unit?.kind === "transcribe-stream" || unit?.kind === "transcribe-chunks") {
        await step.do("pilih-transkripsi", DB_STEP, async () => {
          await setTranscriber(db, ownerId, recordingId, model);
          await updateRecording(db, ownerId, recordingId, { status: "transcribing", progress: "Mentranskripsi", error: null });
        });
        let durationMs = 0;
        let chunksDone = params.chunksDone ?? [];
        if (unit.kind === "transcribe-stream") {
          // Potongan adalah irisan berurutan dari satu berkas: ditranskripsi sekaligus supaya label
          // pembicara konsisten di seluruh rekaman.
          if (!useDeepgram) throw new UserFacingError("Rekaman ini hanya bisa diproses dengan pemisahan pembicara.");
          const result = await step.do("transkripsi", LONG_AI_STEP, async () => {
            await updateRecording(db, ownerId, recordingId, { progress: "Mentranskripsi dan mengenali pembicara" });
            const audio = concatenatedAudio(this.env.AUDIO, job.chunks);
            const [transcription] = await Promise.all([
              deepgram().transcribe({
                audio: audio.stream,
                contentType: job.chunks[0].mimeType,
                languageHint: job.languageHint ?? undefined,
              }),
              audio.done,
            ]);
            await replaceTranscript(db, ownerId, recordingId, placeStreamSegments(job.chunks, transcription.segments));
            await logUsage(db, ownerId, { recordingId, stage: "transkripsi", model, audioMs: transcription.durationMs });
            return { durationMs: transcription.durationMs ?? 0 };
          });
          durationMs = result.durationMs;
        } else {
          // Potongan berdiri sendiri, paling banyak CHUNKS_PER_HOP per instance. Dengan Deepgram, pembicara tiap
          // potongan diberi nomor baru (seq * SPEAKER_STRIDE) karena label antarpotongan tidak bisa dicocokkan;
          // "rapikan-pembicara" memadatkan nomornya sesudah semua potongan selesai.
          const batch = job.chunks.filter((c) => unit.chunkSeqs.includes(c.seq));
          for (let from = 0; from < batch.length; from += TRANSCRIBE_CONCURRENCY) {
            const group = batch.slice(from, from + TRANSCRIBE_CONCURRENCY);
            const results = await Promise.all(
              group.map((chunk) => {
                const i = job.chunks.findIndex((c) => c.seq === chunk.seq);
                const next = job.chunks[i + 1];
                const previous = job.chunks[i - 1];
                const base = chunk.seq * SPEAKER_STRIDE;
                return step.do(`transkripsi-${chunk.seq}`, AI_STEP, async () => {
                  const object = await this.env.AUDIO.get(chunk.r2Key);
                  if (!object) throw new UserFacingError("Audio rekaman tidak ditemukan di penyimpanan.");
                  const transcriber: Transcriber = useDeepgram ? deepgram() : new WorkersAiTranscriber(ai);
                  const transcription = await transcriber.transcribe({
                    audio: object.body,
                    contentType: chunk.mimeType,
                    languageHint: job.languageHint ?? undefined,
                    // Hanya Whisper yang memakainya (initial_prompt); Deepgram nova-3 mengabaikannya.
                    glossary: job.glossary,
                  });
                  const segments = transcription.segments.map((seg) =>
                    seg.speaker === undefined ? seg : { ...seg, speaker: base + Math.min(seg.speaker, SPEAKER_STRIDE - 1) },
                  );
                  await saveChunkSegments(db, ownerId, recordingId, chunk.seq, placeChunkSegments(chunk, next, segments, previous), {
                    usage: { stage: "transkripsi", model, audioMs: transcription.durationMs },
                    progress: `Mentranskripsi bagian ${i + 1} dari ${job.chunks.length}`,
                  });
                  return { durationMs: transcription.durationMs ?? 0 };
                });
              }),
            );
            for (const [offset, result] of results.entries()) durationMs = Math.max(durationMs, group[offset].startMs + result.durationMs);
          }
          chunksDone = [...chunksDone, ...unit.chunkSeqs];
          const remaining = job.chunks.some((c) => !chunksDone.includes(c.seq) && !state.transcribedChunks.includes(c.seq));
          if (remaining) {
            await handOff({ chunksDone });
            return;
          }
          await step.do("rapikan-pembicara", DB_STEP, () => compactSpeakers(db, ownerId, recordingId));
          await step.do("catat-pembicara", DB_STEP, () => recordSpeakers(db, ownerId, recordingId));
        }
        // Tahap 3: memastikan ada ucapan, merapikan ekstraksi lama, lalu lanjut ke tahap ringkasan di instance baru.
        // Bila summary belum diminta (bagian 29), rantai berhenti di "Transkrip siap".
        const waiting = !job.summaryRequested && !state.hasSummary;
        await step.do("transkrip-selesai", DB_STEP, async () => {
          const segments = await loadSegments(db, ownerId, recordingId);
          if (segments.length === 0) throw new UserFacingError("Tidak ada ucapan yang terdengar di rekaman ini.");
          await pruneExtractions(db, ownerId, recordingId, splitIntoParts(segments).length);
          await updateRecording(db, ownerId, recordingId, {
            ...(waiting ? { status: "transcribed", progress: null } : { status: "summarizing", progress: "Menyusun ringkasan" }),
            ...(job.durationMs ? {} : { durationMs: Math.max(durationMs, segments[segments.length - 1].endMs) }),
          });
        });
        if (waiting) return;
        await handOff({ chunksDone });
        return;
      }

      // Tahap 4: ekstraksi per bagian, dengan judul bagian sebelumnya sebagai konteks berjalan.
      if (unit?.kind === "extract" && parts) {
        const titles = new Map(extracted.map((e) => [e.partSeq, e.data.judul]));
        for (const partSeq of unit.partSeqs) {
          const part = parts[partSeq];
          const previousTitles = parts.slice(0, partSeq).flatMap((p) => titles.get(p.partSeq) ?? []);
          const title = await step.do(`ekstraksi-${part.partSeq}`, AI_STEP, async () => {
            const segments = await loadSegments(db, ownerId, recordingId, { fromSeq: part.fromSeq, toSeq: part.toSeq });
            const { system, prompt } = extractionPrompt({
              sessionType: job.sessionType,
              title: job.title,
              transcript: formatSegmentsForPrompt(segments),
              previousTitles,
            });
            const result = await text.generate({ system, prompt, schema: extractionSchema });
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
              status: "summarizing",
              progress: `Menyusun ringkasan: bagian ${part.partSeq + 1} dari ${parts.length}`,
            });
            return data.judul;
          });
          titles.set(part.partSeq, title);
        }
        await handOff();
        return;
      }

      // Tahap 6 dan 7: summary, pemeriksaan mutu, dan satu kali tulis ulang bila perlu.
      if (unit?.kind === "summary") {
        await step.do("summary", LONG_AI_STEP, async () => {
          await updateRecording(db, ownerId, recordingId, { status: "summarizing", progress: "Menyusun ringkasan" });
          const [all, segments] = await Promise.all([loadExtractions(db, ownerId, recordingId), loadSegments(db, ownerId, recordingId)]);
          // Konteks pribadi hanya untuk rekaman di Main Brain; selain itu netral (docs/PLAN.md bagian 30).
          const own = baseSummaryContext(job);
          const result = await summarizeWithCheck(text, {
            base: {
              sessionType: job.sessionType,
              title: job.title,
              durationText: formatTime(segments[segments.length - 1]?.endMs ?? 0),
              context: own.context,
              parts: all,
              prefs: own.prefs,
            },
            extracted: all,
            transcript: new Map(segments.map((s) => [s.seq, s.text])),
            validSeqs: seqSet(segments),
            onUsage: (entry) => logUsage(db, ownerId, { recordingId, stage: entry.stage, model: entry.model, usage: entry.usage }),
          });
          await saveSummary(db, ownerId, {
            recordingId,
            brainId: job.mainBrainId,
            layers: result.layers,
            quality: {
              ...result.quality,
              dropped: result.dropped,
              rewritten: result.rewritten,
              promptVersion: PROMPT_VERSION,
              konteks: own.mode,
            },
            model: result.model,
          });
          // Summary baru tersimpan: "Proses ulang" tidak perlu menyusun ulang lagi (bagian 38).
          if (params.resummarize) await updateRecording(db, ownerId, recordingId, { resummaryPending: false });
        });
        // Susun ulang summary (bagian 30): bagian khusus disusun lagi dari summary baru, sisanya dilewati.
        await handOff(params.resummarize ? { resummarize: false, skipped: [...(params.skipped ?? []), RESUMMARY_DONE] } : {});
        return;
      }

      // Tahap 6b: bagian khusus per jenis sesi (docs/PLAN.md bagian 23). Kegagalannya tidak menggagalkan rekaman;
      // unit ini dilewati di sisa rantai dan pemilik bisa menyusunnya lagi dari halaman rekaman.
      if (unit?.kind === "format") {
        const sessionType = job.sessionType;
        let ok = false;
        if (hasFormat(sessionType)) {
          try {
            await step.do("format-jenis", AI_STEP, async () => {
              await updateRecording(db, ownerId, recordingId, { progress: "Menyusun bagian khusus" });
              const [all, validSeqs, layers] = await Promise.all([
                loadExtractions(db, ownerId, recordingId),
                loadSegmentSeqs(db, ownerId, recordingId),
                loadSummaryLayers(db, ownerId, recordingId, job.mainBrainId),
              ]);
              if (!layers) return;
              const built = await buildKhusus(text, { sessionType, title: job.title, parts: all, summary: layers, validSeqs });
              await logUsage(db, ownerId, { recordingId, stage: "format-jenis", model: built.model, usage: built.usage });
              await saveKhusus(db, ownerId, { recordingId, brainId: job.mainBrainId }, built.khusus);
            });
            ok = true;
          } catch (cause) {
            console.error("bagian khusus gagal disusun", recordingId, cause);
          }
        }
        await handOff(ok ? {} : { skipped: [...(params.skipped ?? []), "format"] });
        return;
      }

      // Ringkasan per pembicara (docs/PLAN.md bagian 19): hanya pembicara yang cukup banyak bicara, paling banyak
      // MAX_SUMMARIZED_SPEAKERS, dan SPEAKERS_PER_HOP per instance.
      const candidates = await step.do("daftar-pembicara", DB_STEP, async () => {
        const known = new Set((await loadSpeakers(db, ownerId, recordingId)).map((s) => s.speaker));
        const wordsBy = new Map<number, number>();
        for (const seg of await loadSegments(db, ownerId, recordingId)) {
          if (seg.speaker === null || !known.has(seg.speaker)) continue;
          wordsBy.set(seg.speaker, (wordsBy.get(seg.speaker) ?? 0) + countWords(seg.text));
        }
        return [...wordsBy.entries()]
          .filter(([, words]) => words >= MIN_SPEAKER_WORDS)
          .sort((a, b) => b[1] - a[1])
          .slice(0, MAX_SUMMARIZED_SPEAKERS)
          .map(([speaker]) => speaker)
          .sort((a, b) => a - b);
      });
      const speakerUnit = nextSpeakerUnit(candidates, params);
      if (speakerUnit.kind === "speakers") {
        for (const speaker of speakerUnit.speakers) {
          await step.do(`pembicara-${speaker}`, AI_STEP, async () => {
            const own = (await loadSegments(db, ownerId, recordingId)).filter((s) => s.speaker === speaker);
            const words = own.reduce((sum, s) => sum + countWords(s.text), 0);
            if (words < MIN_SPEAKER_WORDS) {
              await saveSpeakerSummary(db, ownerId, recordingId, speaker, null);
              return;
            }
            let budget = MAX_SPEAKER_WORDS;
            const included = own.filter((s) => (budget -= countWords(s.text)) >= 0);
            await updateRecording(db, ownerId, recordingId, { progress: `Merangkum ${speakerLabel(speaker)}` });
            const result = await text.generate({
              ...speakerPrompt({
                sessionType: job.sessionType,
                title: job.title,
                speaker: speakerLabel(speaker),
                transcript: formatSegmentsForPrompt(included.map((s) => ({ ...s, speaker: null }))),
              }),
              schema: speakerSummarySchema,
              maxTokens: 3000,
            });
            await logUsage(db, ownerId, { recordingId, stage: "pembicara", model: result.model, usage: result.usage });
            await saveSpeakerSummary(db, ownerId, recordingId, speaker, cleanSpeakerSummary(result.data, seqSet(included)));
          });
        }
        await handOff({ speakersDone: [...(params.speakersDone ?? []), ...speakerUnit.speakers] });
        return;
      }

      await step.do("selesai", DB_STEP, () => updateRecording(db, ownerId, recordingId, { status: "done", progress: null, error: null }));

      // Collective Brain yang dipilih sebelum rekaman selesai (mis. saat mulai merekam) menyusun versinya sekarang.
      // Kegagalannya tidak menggagalkan rekaman; versinya bisa disusun dari halaman rekaman. Paling banyak
      // BRAINS_PER_HOP per instance; sisanya di instance lanjutan (brain yang sudah dimulai tidak terdaftar lagi).
      let moreBrains = false;
      try {
        moreBrains = await step.do("versi-brain", DB_STEP, async () => {
          const pending = await collectiveBrainsToBuild(db, ownerId, recordingId);
          for (const brainId of pending.slice(0, BRAINS_PER_HOP)) {
            await startBrainVersion(db, ownerId, brainId, recordingId);
          }
          return pending.length > BRAINS_PER_HOP;
        });
      } catch (cause) {
        console.error("versi-brain gagal", { recordingId, error: cause instanceof Error ? cause.name : "unknown" });
      }
      if (moreBrains) {
        await handOff();
        return;
      }

      // Saran koneksi (bagian 11) dihitung setelah rekaman selesai; kegagalannya tidak menggagalkan rekaman. Rantai susun
      // ulang summary melewatinya, karena saran koneksi dihitung dari ekstraksi yang tidak berubah.
      if ((params.skipped ?? []).includes(RESUMMARY_DONE)) return;
      try {
        await step.do("saran-koneksi", AI_STEP, async () => {
          // Embedding lama (sebelum rekaman diproses ulang) dihapus supaya dihitung dari ekstraksi terbaru.
          await forgetOwnEmbedding(db, ownerId, recordingId);
          return suggestConnections(db, ownerId, recordingId, aiSuggestDeps(ai, text, db, ownerId, recordingId));
        });
      } catch (cause) {
        console.error("saran-koneksi gagal", { recordingId, error: cause instanceof Error ? cause.name : "unknown" });
      }
    } catch (cause) {
      // Penyebab asli tercatat di log Workers; pengguna hanya melihat pesan umum.
      const chain: string[] = [];
      for (let c: unknown = cause; c instanceof Error && chain.length < 4; c = c.cause) chain.push(`${c.name}: ${c.message}`);
      console.error("pemrosesan gagal", { recordingId, hop, error: chain.join(" <- ").slice(0, 1000) });
      // Pesan disimpan dalam bahasa Indonesia lalu diterjemahkan di klien lewat `t(...)`.
      const shown =
        cause instanceof UserFacingError
          ? cause
          : chain.some((line) => line.includes(DEEPSEEK_ACCOUNT_MESSAGE))
            ? new UserFacingError("Layanan AI sedang tidak tersedia. Hasil yang sudah ada tersimpan; proses ulang lagi beberapa saat lagi.")
            : chain.some((line) => line.includes(AI_QUOTA_MESSAGE))
            ? new UserFacingError("Jatah AI harian sudah habis. Hasil yang sudah ada tersimpan; proses ulang lagi setelah jatahnya pulih (biasanya esok hari).")
            : new UserFacingError("Pemrosesan gagal. Coba lagi beberapa saat lagi.");
      const message = shown.message;
      await step.do("tandai-gagal", DB_STEP, () =>
        updateRecording(db, ownerId, recordingId, { status: "failed", progress: null, error: message }),
      );
      throw cause;
    }
  }
}
