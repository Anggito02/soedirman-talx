import { DeepgramAccountError, DeepgramTranscriber } from "@/lib/ai/deepgram";
import type { Transcriber } from "@/lib/ai/types";
import { WORKERS_AI_MODELS, WorkersAiTranscriber } from "@/lib/ai/workers-ai";
import type { TranscriptionTurn } from "@/lib/quota/store";
import type { Unit } from "../chain";
import { placeChunkSegments, placeStreamSegments, splitIntoParts } from "../parts";
import {
  compactSpeakers,
  loadSegments,
  logUsage,
  pruneExtractions,
  recordSpeakers,
  replaceTranscript,
  saveChunkSegments,
  startTranscription,
  updateRecording,
  type Job,
} from "../store";
import { AI_STEP, DB_STEP, LONG_AI_STEP, transcriptionChoice, UserFacingError, type StageContext } from "./context";

/** Potongan standalone yang ditranskripsi bersamaan, dan jatah nomor pembicara per potongan. */
const TRANSCRIBE_CONCURRENCY = 4;
const SPEAKER_STRIDE = 100;
/** Pemeriksaan giliran per instance (tiap pemeriksaan satu permintaan ke database), dan jedanya. */
const TURN_CHECKS_PER_HOP = 10;
const TURN_CHECK_EVERY = "1 minute";

type TranscribeUnit = Extract<Unit, { kind: "transcribe-stream" | "transcribe-chunks" }>;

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
 * Menunggu giliran transkripsi: satu rekaman sekaligus per pengguna (docs/PLAN.md bagian 39). `false` bila instance ini
 * sempat menunggu: penantian atau transkripsinya dilanjutkan instance baru dengan jatah permintaan yang segar.
 */
async function waitForTurn({ step, db, ownerId, recordingId, state }: StageContext, model: string): Promise<boolean> {
  const resumed = state.transcribedChunks.length > 0;
  for (let attempt = 0; attempt < TURN_CHECKS_PER_HOP; attempt++) {
    if (attempt > 0) await step.sleep(`tunggu-giliran-${attempt}`, TURN_CHECK_EVERY);
    // Instance yang dimulai kode lama bisa menyimpan hasil lain: kosong atau `true` berarti mulai, `false` berarti batas
    // tercapai.
    const turn = (await step.do(attempt === 0 ? "pilih-transkripsi" : `pilih-transkripsi-${attempt}`, DB_STEP, () =>
      startTranscription(db, ownerId, recordingId, model, { resumed }),
    )) as TranscriptionTurn | boolean | undefined;
    if (turn === "gone") throw new UserFacingError("Rekaman tidak ditemukan.");
    if (turn === "quota" || turn === false) {
      throw new UserFacingError("Batas 5 jam audio per hari sudah tercapai. Rekaman tersimpan; proses ulang lagi besok.");
    }
    if (turn !== "wait") return attempt === 0;
  }
  return false;
}

/** Tahap 1 sampai 3: transkripsi, pemisahan pembicara, dan pemeriksaan bahwa ada ucapan. */
export async function transcribe(ctx: StageContext, unit: TranscribeUnit): Promise<void> {
  const { step, db, ownerId, recordingId, params, job, state, handOff } = ctx;
  const { model } = transcriptionChoice(ctx.env, job);
  if (!(await waitForTurn(ctx, model))) {
    await handOff();
    return;
  }
  let chunksDone = params.chunksDone ?? [];
  let durationMs: number;
  if (unit.kind === "transcribe-stream") {
    durationMs = await transcribeStream(ctx);
  } else {
    durationMs = await transcribeChunks(ctx, unit.chunkSeqs);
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
}

/** Satu berkas utuh lewat Deepgram. @returns lama audio dalam milidetik. */
async function transcribeStream(ctx: StageContext): Promise<number> {
  const { env, step, db, ownerId, recordingId, job } = ctx;
  const { useDeepgram, model } = transcriptionChoice(env, job);
  // Potongan adalah irisan berurutan dari satu berkas: ditranskripsi sekaligus supaya label
  // pembicara konsisten di seluruh rekaman.
  if (!useDeepgram) throw new UserFacingError("Rekaman ini hanya bisa diproses dengan pemisahan pembicara.");
  const result = await step.do("transkripsi", LONG_AI_STEP, async () => {
    await updateRecording(db, ownerId, recordingId, { progress: "Mentranskripsi dan mengenali pembicara" });
    const audio = concatenatedAudio(env.AUDIO, job.chunks);
    const [transcription] = await Promise.all([
      new DeepgramTranscriber(env.DEEPGRAM_API_KEY).transcribe({
        audio: audio.stream,
        contentType: job.chunks[0].mimeType,
        languageHint: job.languageHint ?? undefined,
        glossary: job.glossary,
      }),
      audio.done,
    ]).catch((cause: unknown) => {
      // Satu aliran tidak bisa dipecah untuk Whisper; pesannya diperjelas supaya pemilik tahu sebabnya (bagian 43).
      if (cause instanceof DeepgramAccountError) {
        throw new UserFacingError("Layanan transkripsi menolak kunci aksesnya. Hubungi pengelola aplikasi, lalu proses ulang.");
      }
      throw cause;
    });
    await replaceTranscript(db, ownerId, recordingId, placeStreamSegments(job.chunks, transcription.segments));
    await logUsage(db, ownerId, { recordingId, stage: "transkripsi", model, audioMs: transcription.durationMs });
    return { durationMs: transcription.durationMs ?? 0 };
  });
  return result.durationMs;
}

/** Potongan berdiri sendiri, beberapa sekaligus. @returns posisi akhir audio yang ditranskripsi, dalam milidetik. */
async function transcribeChunks(ctx: StageContext, chunkSeqs: number[]): Promise<number> {
  const { env, step, db, ownerId, recordingId, job, ai } = ctx;
  const { useDeepgram, model } = transcriptionChoice(env, job);
  let durationMs = 0;
  // Potongan berdiri sendiri, paling banyak CHUNKS_PER_HOP per instance. Dengan Deepgram, pembicara tiap
  // potongan diberi nomor baru (seq * SPEAKER_STRIDE) karena label antarpotongan tidak bisa dicocokkan;
  // "rapikan-pembicara" memadatkan nomornya sesudah semua potongan selesai.
  const batch = job.chunks.filter((c) => chunkSeqs.includes(c.seq));
  for (let from = 0; from < batch.length; from += TRANSCRIBE_CONCURRENCY) {
    const group = batch.slice(from, from + TRANSCRIBE_CONCURRENCY);
    const results = await Promise.all(
      group.map((chunk) => {
        const i = job.chunks.findIndex((c) => c.seq === chunk.seq);
        const next = job.chunks[i + 1];
        const previous = job.chunks[i - 1];
        const base = chunk.seq * SPEAKER_STRIDE;
        return step.do(`transkripsi-${chunk.seq}`, AI_STEP, async () => {
          const run = async (transcriber: Transcriber) => {
            const object = await env.AUDIO.get(chunk.r2Key);
            if (!object) throw new UserFacingError("Audio rekaman tidak ditemukan di penyimpanan.");
            return transcriber.transcribe({
              audio: object.body,
              contentType: chunk.mimeType,
              languageHint: job.languageHint ?? undefined,
              // Whisper memakainya sebagai initial_prompt; Deepgram mengabaikannya (keyterm dimatikan, bagian 43).
              glossary: job.glossary,
            });
          };
          let usedModel = model;
          let fallback: string | undefined;
          let transcription;
          try {
            transcription = await run(useDeepgram ? new DeepgramTranscriber(env.DEEPGRAM_API_KEY) : new WorkersAiTranscriber(ai));
          } catch (cause) {
            // Kunci Deepgram salah atau saldonya habis: rekaman tetap diproses dengan Whisper, tanpa pemisahan
            // pembicara, daripada gagal seluruhnya (docs/PLAN.md bagian 43).
            if (!(cause instanceof DeepgramAccountError)) throw cause;
            console.error("Deepgram menolak akun, beralih ke Whisper", { recordingId, status: cause.status });
            usedModel = fallback = WORKERS_AI_MODELS.transcribe;
            transcription = await run(new WorkersAiTranscriber(ai));
          }
          const segments = transcription.segments.map((seg) =>
            seg.speaker === undefined ? seg : { ...seg, speaker: base + Math.min(seg.speaker, SPEAKER_STRIDE - 1) },
          );
          await saveChunkSegments(db, ownerId, recordingId, chunk.seq, placeChunkSegments(chunk, next, segments, previous), {
            usage: { stage: "transkripsi", model: usedModel, audioMs: transcription.durationMs },
            progress: `Mentranskripsi bagian ${i + 1} dari ${job.chunks.length}`,
            transcriber: fallback,
          });
          return { durationMs: transcription.durationMs ?? 0 };
        });
      }),
    );
    for (const [offset, result] of results.entries()) durationMs = Math.max(durationMs, group[offset].startMs + result.durationMs);
  }
  return durationMs;
}
