import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { GEMINI_TTS, GeminiSpeechSynthesizer } from "@/lib/ai/gemini-tts";
import { WorkersAiJsonGenerator, type AiRunner } from "@/lib/ai/workers-ai";
import { WAV_HEADER_BYTES, wavHeader } from "@/lib/audio/wav";
import { recapKey, recapPartKey } from "@/lib/recordings/keys";
import { nameLayers, namesOf, speakerName } from "@/lib/recordings/speakers";
import { formatTime } from "./parts";
import { recapScriptPrompt } from "./prompts";
import { loadRecapSource, updateRecap } from "./recap-store";
import { cleanScript } from "./recap-script";
import { recapScriptSchema } from "./schemas";
import { logUsage } from "./store";

export interface RecapParams {
  recordingId: string;
  ownerId: string;
}

const AI_STEP: WorkflowStepConfig = {
  retries: { limit: 2, delay: "15 seconds", backoff: "exponential" },
  timeout: "10 minutes",
};
/** Kuota gratis Gemini membatasi permintaan per menit; jeda ulang dibuat lebih panjang. */
const TTS_STEP: WorkflowStepConfig = {
  retries: { limit: 4, delay: "30 seconds", backoff: "exponential" },
  timeout: "5 minutes",
};
const DB_STEP: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" } };

/** Arahan gaya baca supaya terdengar seperti orang bercerita, bukan mesin (docs/PLAN.md bagian 20). */
export const RECAP_STYLE =
  "Bacakan dalam bahasa Indonesia dengan santai dan hangat, seperti teman yang menceritakan ulang isi pertemuan. " +
  "Tempo sedang, intonasi alami, jeda singkat di akhir kalimat.";

/** Jeda antarparagraf. */
const PAUSE_MS = 600;

class UserFacingError extends NonRetryableError {}

/**
 * Rekap suara satu rekaman: naskah lisan dari summary, suara per paragraf, lalu digabung menjadi satu WAV
 * di R2. Dijalankan saat pengguna menekan tombol, tidak otomatis.
 */
export class RecapPipeline extends WorkflowEntrypoint<Env, RecapParams> {
  async run(event: WorkflowEvent<RecapParams>, step: WorkflowStep) {
    const { recordingId, ownerId } = event.payload;
    const db = this.env.DATABASE_URL;
    const ai = this.env.AI as unknown as AiRunner;
    try {
      const prepared = await step.do("naskah", AI_STEP, async () => {
        const source = await loadRecapSource(db, ownerId, recordingId);
        if (!source) throw new UserFacingError("Ringkasan rekaman ini belum ada.");
        const names = namesOf(source.speakers);
        const result = await new WorkersAiJsonGenerator(ai).generate({
          ...recapScriptPrompt({
            sessionType: source.sessionType,
            title: source.title,
            durationText: formatTime(source.durationMs ?? 0),
            summary: nameLayers(source.layers, names),
            speakers: source.speakers
              .filter((s) => s.pokok.length > 0)
              .map((s) => ({ label: speakerName(names, s.speaker), pokok: s.pokok })),
          }),
          schema: recapScriptSchema,
          maxTokens: 2500,
        });
        await logUsage(db, ownerId, { recordingId, stage: "rekap-naskah", model: result.model, usage: result.usage });
        const script = cleanScript(result.data);
        if (script.paragraf.length === 0) throw new UserFacingError("Naskah rekap kosong. Coba buat ulang.");
        await updateRecap(db, ownerId, recordingId, { script });
        return { paragraf: script.paragraf, summaryAt: source.summaryAt };
      });

      if (!this.env.GEMINI_API_KEY) throw new UserFacingError("Layanan suara belum disiapkan.");
      const tts = new GeminiSpeechSynthesizer(this.env.GEMINI_API_KEY);
      const parts: Array<{ bytes: number; sampleRate: number }> = [];
      for (const [i, text] of prepared.paragraf.entries()) {
        parts.push(
          await step.do(`suara-${i}`, TTS_STEP, async () => {
            const speech = await tts.synthesize({ text, style: RECAP_STYLE });
            await this.env.AUDIO.put(recapPartKey(ownerId, recordingId, i), speech.pcm);
            await logUsage(db, ownerId, {
              recordingId,
              stage: "rekap-suara",
              model: GEMINI_TTS.model,
              usage: speech.usage,
            });
            return { bytes: speech.pcm.byteLength, sampleRate: speech.sampleRate };
          }),
        );
      }

      await step.do("gabung", DB_STEP, async () => {
        const sampleRate = parts[0].sampleRate;
        if (parts.some((p) => p.sampleRate !== sampleRate)) throw new Error("laju sampel suara berbeda antarbagian");
        // PCM 16-bit mono: 2 byte per sampel.
        const pause = new Uint8Array(Math.round((PAUSE_MS / 1000) * sampleRate) * 2);
        const pcmBytes = parts.reduce((sum, p) => sum + p.bytes, 0) + pause.byteLength * (parts.length - 1);
        const total = WAV_HEADER_BYTES + pcmBytes;
        const { readable, writable } = new FixedLengthStream(total);
        const send = (stream: ReadableStream) => stream.pipeTo(writable, { preventClose: true });
        const pump = (async () => {
          try {
            await send(new Response(wavHeader(pcmBytes / 2, sampleRate)).body!);
            for (let i = 0; i < parts.length; i++) {
              if (i > 0) await send(new Response(pause).body!);
              const object = await this.env.AUDIO.get(recapPartKey(ownerId, recordingId, i));
              if (!object) throw new Error(`bagian rekap ${i} hilang`);
              await send(object.body);
            }
            await writable.close();
          } catch (cause) {
            await writable.abort(cause).catch(() => {});
            throw cause;
          }
        })();
        await Promise.all([
          this.env.AUDIO.put(recapKey(ownerId, recordingId), readable, { httpMetadata: { contentType: "audio/wav" } }),
          pump,
        ]);
        await updateRecap(db, ownerId, recordingId, {
          status: "done",
          r2Key: recapKey(ownerId, recordingId),
          sizeBytes: total,
          durationMs: Math.round((pcmBytes / 2 / sampleRate) * 1000),
          voice: `${GEMINI_TTS.model}/${GEMINI_TTS.voice}`,
          error: null,
          summaryAt: new Date(prepared.summaryAt),
        });
      });
      // Bagian dihapus setelah baris diperbarui, supaya "gabung" aman diulang bila pembaruan gagal.
      // Gagal menghapus bagian tidak fatal: rekap sudah jadi dan tidak boleh ditandai gagal karenanya.
      await step
        .do("bersihkan-bagian", DB_STEP, () =>
          this.env.AUDIO.delete(parts.map((_, i) => recapPartKey(ownerId, recordingId, i))),
        )
        .catch(() => {});
    } catch (cause) {
      const message = cause instanceof UserFacingError ? cause.message : "Rekap suara gagal dibuat. Coba lagi nanti.";
      await step.do("tandai-gagal", DB_STEP, () =>
        updateRecap(db, ownerId, recordingId, { status: "failed", error: message }),
      );
      throw cause;
    }
  }
}
