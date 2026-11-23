import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { DeepgramTranscriber } from "@/lib/ai/deepgram";
import { workersAiSuggestDeps } from "@/lib/connections/ai";
import { forgetOwnEmbedding } from "@/lib/connections/store";
import { suggestConnections } from "@/lib/connections/suggest";
import type { Transcriber } from "@/lib/ai/types";
import {
  WorkersAiJsonGenerator,
  WorkersAiTranscriber,
  WORKERS_AI_MODELS,
  type AiRunner,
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
import { cleanExtraction, cleanSpeakerSummary, cleanSummary, coverageGaps } from "./postprocess";
import { extractionPrompt, PROMPT_VERSION, qualityPrompt, speakerPrompt, summaryPrompt } from "./prompts";
import { extractionSchema, qualitySchema, speakerSummarySchema, summarySchema } from "./schemas";
import {
  loadExtractions,
  loadJob,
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
/** Satu transkripsi atas seluruh rekaman; rekaman 4 jam butuh beberapa menit di Deepgram. */
const LONG_AI_STEP: WorkflowStepConfig = { ...AI_STEP, timeout: "30 minutes" };

/** Bahasa yang tidak didukung Deepgram tetap memakai Whisper, tanpa label pembicara (bagian 19). */
const WHISPER_ONLY_LANGUAGES = new Set(["jv", "su"]);
/** Pembicara yang ucapannya sesedikit ini tidak dirangkum tersendiri. */
/** Potongan standalone yang ditranskripsi bersamaan, dan jatah nomor pembicara per potongan. */
const TRANSCRIBE_CONCURRENCY = 4;
const SPEAKER_STRIDE = 100;
/** Batas pembicara yang dirangkum per rekaman. */
const MAX_SUMMARIZED_SPEAKERS = 8;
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

      // Tahap 1: transkripsi. Deepgram memisahkan pembicara; Whisper untuk bahasa Jawa dan Sunda.
      const useDeepgram = Boolean(this.env.DEEPGRAM_API_KEY) && !WHISPER_ONLY_LANGUAGES.has(job.languageHint ?? "");
      const deepgram = () => new DeepgramTranscriber(this.env.DEEPGRAM_API_KEY);
      const model = useDeepgram ? DeepgramTranscriber.MODEL : WORKERS_AI_MODELS.transcribe;
      await step.do("pilih-transkripsi", DB_STEP, () => setTranscriber(db, ownerId, recordingId, model));
      let durationMs = 0;

      if (job.layout === "stream") {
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
        // Potongan berdiri sendiri. Dengan Deepgram, pembicara tiap potongan diberi nomor baru karena
        // label antarpotongan tidak bisa dicocokkan; pengguna menyatukannya dengan memberi nama yang sama.
        // Potongan diproses berkelompok secara paralel. Tiap potongan memakai basis nomor pembicara tetap
        // (seq * SPEAKER_STRIDE) supaya tidak bergantung pada potongan sebelumnya; "rapikan-pembicara"
        // memadatkan nomornya sesudah semua selesai.
        for (let from = 0; from < job.chunks.length; from += TRANSCRIBE_CONCURRENCY) {
          const batch = job.chunks.slice(from, from + TRANSCRIBE_CONCURRENCY);
          const results = await Promise.all(
            batch.map((chunk, offset) => {
              const i = from + offset;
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
                const placed = placeChunkSegments(chunk, next, segments, previous);
                await saveChunkSegments(db, ownerId, recordingId, chunk.seq, placed);
                await logUsage(db, ownerId, { recordingId, stage: "transkripsi", model, audioMs: transcription.durationMs });
                await updateRecording(db, ownerId, recordingId, {
                  progress: `Mentranskripsi bagian ${i + 1} dari ${job.chunks.length}`,
                });
                return { durationMs: transcription.durationMs ?? 0 };
              });
            }),
          );
          for (const [offset, result] of results.entries()) {
            durationMs = Math.max(durationMs, batch[offset].startMs + result.durationMs);
          }
        }
        await step.do("rapikan-pembicara", DB_STEP, () => compactSpeakers(db, ownerId, recordingId));
        await step.do("catat-pembicara", DB_STEP, () => recordSpeakers(db, ownerId, recordingId));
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
      const summaryLayers = await step.do("summary", AI_STEP, async () => {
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
          prefs: job.prefs,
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
        return cleaned.layers;
      });

      // Tahap 6b: bagian khusus per jenis sesi (docs/PLAN.md bagian 23). Kegagalannya tidak menggagalkan rekaman;
      // pemilik bisa menyusunnya lagi dari halaman rekaman.
      const sessionType = job.sessionType;
      if (hasFormat(sessionType)) {
        try {
          await step.do("format-jenis", AI_STEP, async () => {
            await updateRecording(db, ownerId, recordingId, { progress: "Menyusun bagian khusus" });
            const [extracted, validSeqs] = await Promise.all([
              loadExtractions(db, ownerId, recordingId),
              loadSegmentSeqs(db, ownerId, recordingId),
            ]);
            const built = await buildKhusus(new WorkersAiJsonGenerator(ai), {
              sessionType,
              title: job.title,
              parts: extracted,
              summary: summaryLayers,
              validSeqs,
            });
            await logUsage(db, ownerId, { recordingId, stage: "format-jenis", model: built.model, usage: built.usage });
            await saveKhusus(db, ownerId, { recordingId, brainId: job.mainBrainId }, built.khusus);
          });
        } catch (cause) {
          console.error("bagian khusus gagal disusun", recordingId, cause);
        }
      }

      // Ringkasan per pembicara (docs/PLAN.md bagian 19).
      // Hanya pembicara yang cukup banyak bicara, dan paling banyak MAX_SUMMARIZED_SPEAKERS: pada rekaman
      // standalone nomor pembicara dibuat baru per potongan, sehingga jumlahnya bisa ratusan.
      const speakers = await step.do("daftar-pembicara", DB_STEP, async () => {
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
      for (const speaker of speakers) {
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
          const result = await new WorkersAiJsonGenerator(ai).generate({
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

      await step.do("selesai", DB_STEP, () =>
        updateRecording(db, ownerId, recordingId, { status: "done", progress: null, error: null }),
      );

      // Saran koneksi (bagian 11) dihitung setelah rekaman selesai; kegagalannya tidak menggagalkan rekaman.
      try {
        await step.do("saran-koneksi", AI_STEP, async () => {
          // Embedding lama (sebelum rekaman diproses ulang) dihapus supaya dihitung dari ekstraksi terbaru.
          await forgetOwnEmbedding(db, ownerId, recordingId);
          const result = await suggestConnections(db, ownerId, recordingId, workersAiSuggestDeps(ai, db, ownerId, recordingId));
          return result;
        });
      } catch (cause) {
        console.error("saran-koneksi gagal", { recordingId, error: cause instanceof Error ? cause.name : "unknown" });
      }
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
