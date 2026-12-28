import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { reasoner, textGenerator } from "@/lib/ai/text";
import type { JsonGenerator } from "@/lib/ai/types";
import { AiProviderError, aiRunner, WorkersAiEmbedder } from "@/lib/ai/workers-ai";
import { brainMaterial } from "@/lib/concepts/merge";
import { mergeBrainConcepts } from "@/lib/concepts/store";
import { DEFAULT_PREFS } from "@/lib/prefs/schemas";
import { loadBrainSource, loadConceptEdits, saveBrainSummary, updateBrainSummary } from "./brain-store";
import { conceptDocToPeta } from "@/lib/maps/concept-doc";
import { buildKhusus, hasFormat, loadKhusus } from "./format";
import { formatTime } from "./parts";
import { cleanBrainSummary, keepsDraftContent, settleDifferences } from "./postprocess";
import { loadBrainFocus, updateSummaryJob } from "./brain-recording";
import { brainAnalysisPrompt, brainCheckPrompt, brainSummaryPrompt, conceptMatchPrompt, PROMPT_VERSION, type BrainFeedback } from "./prompts";
import { summarizeWithCheck } from "./summarize";
import { brainCheckSchema, brainSummarySchema, conceptMatchSchema } from "./schemas";
import { loadExtractions, loadExtractionsOf, loadJob, loadSegments, logUsage, saveSummary, seqSet } from "./store";

export interface BrainParams {
  brainId: string;
  ownerId: string;
  /** Bila diisi: menyusun summary rekaman ini versi brain tersebut (tahap 6 per brain), bukan summary brain. */
  recordingId?: string;
}

const AI_STEP: WorkflowStepConfig = {
  retries: { limit: 2, delay: "15 seconds", backoff: "exponential" },
  timeout: "10 minutes",
};
/** "sesuaikan" memanggil model teks dua kali (summary dan bagian khusus), masing-masing bisa sampai 120 detik DeepSeek
 * ditambah cadangan Workers AI (docs/PLAN.md bagian 37). */
const LONG_AI_STEP: WorkflowStepConfig = { ...AI_STEP, timeout: "30 minutes" };
const DB_STEP: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" } };

class UserFacingError extends NonRetryableError {}

/**
 * Summary tingkat brain: menggabungkan summary rekaman-rekaman di sebuah brain menjadi satu summary dan satu
 * peta, lalu memperbarui konteks brain (docs/PLAN.md bagian 8 tahap 8 dan bagian 14, Fase 2).
 * Dijalankan saat pengguna menekan tombol, tidak otomatis.
 */
export class BrainPipeline extends WorkflowEntrypoint<Env, BrainParams> {
  async run(event: WorkflowEvent<BrainParams>, step: WorkflowStep) {
    const { brainId, ownerId, recordingId } = event.payload;
    const db = this.env.DATABASE_URL;
    const ai = aiRunner(this.env.AI);
    const text = textGenerator(this.env);
    if (recordingId) return this.adaptRecording(step, db, text, ownerId, brainId, recordingId);
    // Tahap 5: konsep dari peta tiap rekaman disatukan lebih dulu, supaya peta gabungan sudah siap saat summary
    // ditandai selesai. Kegagalannya tidak menggagalkan summary; halaman memakai peta buatan AI sebagai cadangan.
    try {
      await step.do("gabung-konsep", AI_STEP, async () => {
        const source = await loadBrainSource(db, ownerId, brainId);
        if (!source || source.recordings.length === 0) return { concepts: 0 };
        // Bahan: peta ringkas tiap rekaman ditambah konsep ekstraksi yang paling banyak disebut (bagian 33). Dibatasi
        // per rekaman supaya panggilan embedding dan konfirmasi tetap di bawah batas permintaan keluar Worker.
        const ids = source.recordings.map((r) => r.id);
        const [extracted, edited] = await Promise.all([loadExtractionsOf(db, ownerId, ids), loadConceptEdits(db, ownerId, brainId, ids)]);
        const result = await mergeBrainConcepts(
          db,
          ownerId,
          brainId,
          // Peta konsep rekaman yang sudah disunting menggantikan peta otomatis dan konsep ekstraksinya (bagian 35).
          source.recordings.map((r) => {
            const edit = edited.get(r.id);
            return edit ? brainMaterial(r.id, conceptDocToPeta(edit), []) : brainMaterial(r.id, r.layers.peta, extracted.get(r.id) ?? []);
          }),
          {
            embed: (texts) => new WorkersAiEmbedder(ai).embed(texts),
            confirm: async (pairs) => {
              const answer = await text
                .generate({
                  ...conceptMatchPrompt({ brain: source.name, pairs }),
                  schema: conceptMatchSchema,
                  maxTokens: 500,
                })
                .catch((cause: unknown) => {
                  // Balasan yang tidak dikenali tidak membaik dengan diulang; sesuai aturan "bila ragu, anggap berbeda".
                  if (cause instanceof AiProviderError && !cause.retryable) return null;
                  throw cause;
                });
              if (!answer) return pairs.map(() => false);
              await logUsage(db, ownerId, { recordingId: null, stage: "gabung-konsep", model: answer.model, usage: answer.usage });
              const same = new Set(answer.data.sama);
              return pairs.map((_, i) => same.has(i + 1));
            },
          },
        ).catch((cause: unknown) => {
          // Galat penyedia yang tidak bisa pulih (mis. bentuk embedding salah) tidak perlu diulang.
          if (cause instanceof AiProviderError && !cause.retryable) throw new NonRetryableError(cause.message);
          throw cause;
        });
        return result;
      });
    } catch (cause) {
      // Summary tetap disusun dengan peta buatan AI sebagai cadangan; jejaknya dicatat tanpa isi rekaman.
      console.error("gabung-konsep gagal", { brainId, error: cause instanceof Error ? cause.name : "unknown" });
    }

    try {
      // Bahan dimuat di dalam tiap langkah, bukan dikembalikan dari langkah: hasil langkah Workflow dibatasi 1 MB.
      const load = async () => {
        const loaded = await loadBrainSource(db, ownerId, brainId);
        if (!loaded) throw new UserFacingError("Brain tidak ditemukan.");
        if (loaded.recordings.length === 0) throw new UserFacingError("Belum ada rekaman yang selesai diproses di brain ini.");
        return loaded;
      };
      const count = await step.do("hitung-bahan", DB_STEP, async () => (await load()).recordings.length);
      const invalidShape = (cause: unknown) => {
        // Bentuk keluaran yang salah tidak membaik dengan mengulang persis yang sama; gagal lebih cepat.
        if (cause instanceof AiProviderError && !cause.retryable) {
          throw new UserFacingError("Model menyusun ringkasan dalam bentuk yang tidak dikenali. Coba lagi.");
        }
        throw cause;
      };

      // Langkah 1 (docs/PLAN.md bagian 43): analisis lintas rekaman dengan model berpikir. Bila gagal, rekap tetap
      // disusun tanpa analisis.
      const thinker = reasoner(this.env);
      let analisis: string | null = null;
      if (thinker && count > 1) {
        try {
          analisis = await step.do("analisis", LONG_AI_STEP, async () => {
            // Token berpikir ikut dihitung di max_tokens; 16K habis untuk berpikir pada bahan 15 rekaman (uji swarm 2).
            const result = await thinker.generateText({ ...brainAnalysisPrompt(await load()), maxTokens: 32_000 });
            await logUsage(db, ownerId, { recordingId: null, stage: "brain-analisis", model: result.model, usage: result.usage });
            return result.text.slice(0, 40_000);
          });
        } catch (cause) {
          console.error("analisis brain gagal", { brainId, error: describeError(cause) });
        }
      }

      // Langkah 2: penulisan dari bahan dan analisis.
      const draft = await step.do("susun", LONG_AI_STEP, async () => {
        const result = await text
          .generate({ ...brainSummaryPrompt({ ...(await load()), analisis }), schema: brainSummarySchema, maxTokens: 8000 })
          .catch(invalidShape);
        await logUsage(db, ownerId, { recordingId: null, stage: "brain", model: result.model, usage: result.usage });
        return { layers: cleanBrainSummary(result.data, count), model: result.model };
      });

      // Langkah 3: pemeriksaan angka, nama, dan cakupan; bila ada masalah, satu kali tulis ulang.
      let final = draft;
      let feedback: BrainFeedback | null = null;
      try {
        feedback = await step.do("periksa", AI_STEP, async () => {
          const result = await text.generate({
            ...brainCheckPrompt({ ...(await load()), draft: draft.layers }),
            schema: brainCheckSchema,
            maxTokens: 3000,
          });
          await logUsage(db, ownerId, { recordingId: null, stage: "brain-periksa", model: result.model, usage: result.usage });
          return {
            masalah: result.data.masalah.slice(0, 20),
            rekamanTerlewat: result.data.rekamanTerlewat.filter((n) => n >= 1 && n <= count),
          };
        });
      } catch (cause) {
        console.error("pemeriksaan summary brain gagal", { brainId, error: describeError(cause) });
      }
      if (feedback && (feedback.masalah.length > 0 || feedback.rekamanTerlewat.length > 0)) {
        const issues = feedback;
        try {
          final = await step.do("tulis-ulang", LONG_AI_STEP, async () => {
            const result = await text.generate({
              ...brainSummaryPrompt({ ...(await load()), analisis, feedback: issues }),
              schema: brainSummarySchema,
              maxTokens: 8000,
            });
            await logUsage(db, ownerId, { recordingId: null, stage: "brain-tulis-ulang", model: result.model, usage: result.usage });
            const layers = cleanBrainSummary(result.data, count);
            // Tulis ulang yang membuang bagian draf (mis. dijawab model cadangan) lebih buruk daripada drafnya.
            if (!keepsDraftContent(draft.layers, layers)) {
              console.error("tulis ulang summary brain membuang isi draf; draf dipakai", { brainId, model: result.model });
              return draft;
            }
            return { layers, model: draft.model };
          });
        } catch (cause) {
          // Draf pertama tetap dipakai daripada rekap gagal seluruhnya.
          console.error("tulis ulang summary brain gagal", { brainId, error: describeError(cause) });
        }
      }

      await step.do("simpan", DB_STEP, async () => {
        const source = await load();
        const chosen = final.layers.poinKunci.length === 0 && final.layers.tema.length === 0 ? draft.layers : final.layers;
        // Perbedaan selalu dari draf, tanpa butir yang ditandai pemeriksa (docs/PLAN.md bagian 43).
        const layers = { ...chosen, perbedaan: settleDifferences(draft.layers.perbedaan, feedback?.masalah ?? []) };
        console.info("perbedaan summary brain", {
          brainId,
          draf: draft.layers.perbedaan.length,
          ditandai: (feedback?.masalah ?? []).filter((m) => m.bagian.toLowerCase().startsWith("perbedaan")).length,
          disimpan: layers.perbedaan.length,
        });
        if (layers.poinKunci.length === 0 && layers.tema.length === 0) {
          throw new UserFacingError("Hasil summary brain tidak merujuk rekaman mana pun. Coba lagi.");
        }
        await saveBrainSummary(db, ownerId, brainId, {
          layers,
          recordingIds: source.recordings.map((r) => r.id),
          sourceAt: source.sourceAt,
          model: final.model,
        });
      });
    } catch (cause) {
      const message =
        cause instanceof UserFacingError ? cause.message : "Summary brain gagal disusun. Coba lagi beberapa saat lagi.";
      await step.do("tandai-gagal", DB_STEP, () => updateBrainSummary(db, ownerId, brainId, { status: "failed", error: message }));
      throw cause;
    }
  }

  /**
   * Summary satu rekaman versi brain tertentu (tahap 6 per brain): disusun dari ekstraksi yang sudah ada, tanpa
   * memproses ulang audio, dengan penekanan sesuai topik brain dan preferensi pemilik. Tahap 7 tidak dijalankan.
   */
  private async adaptRecording(step: WorkflowStep, db: string, text: JsonGenerator, ownerId: string, brainId: string, recordingId: string) {
    try {
      await step.do("sesuaikan", LONG_AI_STEP, async () => {
        const [target, job, extracted, segments] = await Promise.all([
          loadBrainFocus(db, ownerId, brainId, recordingId),
          loadJob(db, ownerId, recordingId),
          loadExtractions(db, ownerId, recordingId),
          loadSegments(db, ownerId, recordingId),
        ]);
        if (!target) throw new UserFacingError("Rekaman ini tidak ada di brain tersebut.");
        // Aturan 7: versi Collective Brain disusun tanpa konteks Main Brain dan tanpa preferensi pribadi siapa pun.
        const shared = target.type === "collective";
        if (extracted.length === 0) throw new UserFacingError("Rekaman ini belum selesai diproses.");
        // Tahap 6 dan 7 seperti versi Main Brain: summary, pemeriksaan mutu, dan satu kali tulis ulang bila perlu
        // (docs/PLAN.md bagian 43).
        const result = await summarizeWithCheck(text, {
          base: {
            sessionType: job.sessionType,
            title: job.title,
            durationText: formatTime(segments[segments.length - 1]?.endMs ?? 0),
            context: { summary: shared ? target.contextSummary : job.brainSummary },
            parts: extracted,
            prefs: shared ? DEFAULT_PREFS : job.prefs,
            brainFocus: target.focus,
            kamus: job.kamus,
          },
          extracted,
          transcript: new Map(segments.map((s) => [s.seq, s.text])),
          validSeqs: seqSet(segments),
          onUsage: (entry) =>
            logUsage(db, ownerId, {
              recordingId,
              stage: entry.stage === "summary" ? "summary-brain" : `${entry.stage}-brain`,
              model: entry.model,
              usage: entry.usage,
            }),
        }).catch((cause: unknown) => {
          if (cause instanceof AiProviderError && !cause.retryable) {
            throw new UserFacingError("Model menyusun summary dalam bentuk yang tidak dikenali. Coba lagi.");
          }
          throw cause;
        });
        const cleaned = { layers: result.layers };
        // Tahap 6b (docs/PLAN.md bagian 23): bagian khusus ikut disusun untuk versi ini. Bila gagal, summary
        // versi brain tetap disimpan tanpa bagian khusus.
        let layers = cleaned.layers;
        if (hasFormat(job.sessionType)) {
          const built = await buildKhusus(text, {
            sessionType: job.sessionType,
            title: job.title,
            parts: extracted,
            summary: cleaned.layers,
            validSeqs: seqSet(segments),
            kamus: job.kamus,
          }).catch((cause: unknown) => {
            console.error("bagian khusus versi brain gagal disusun", recordingId, cause);
            return null;
          });
          if (built) {
            await logUsage(db, ownerId, { recordingId, stage: "format-jenis", model: built.model, usage: built.usage });
            layers = { ...layers, khusus: built.khusus };
          } else {
            // Bagian khusus versi sebelumnya dipertahankan daripada hilang karena penyusunan ulang ini gagal.
            const previous = await loadKhusus(db, ownerId, { recordingId, brainId });
            if (previous) layers = { ...layers, khusus: previous };
          }
        }
        await saveSummary(db, ownerId, {
          recordingId,
          brainId,
          layers,
          quality: { ...result.quality, dropped: result.dropped, rewritten: result.rewritten, promptVersion: PROMPT_VERSION, konteks: shared ? "netral" : "pribadi" },
          model: result.model,
        });
        await updateSummaryJob(db, ownerId, recordingId, brainId, { status: "done" });
      });
    } catch (cause) {
      const message = cause instanceof UserFacingError ? cause.message : "Summary versi brain gagal disusun. Coba lagi beberapa saat lagi.";
      await step.do("tandai-gagal", DB_STEP, () => updateSummaryJob(db, ownerId, recordingId, brainId, { status: "failed", error: message }));
      throw cause;
    }
  }
}

/** Nama dan pesan galat untuk log. Pesan galat penyedia AI hanya memuat nama model dan status, bukan isi rekaman. */
function describeError(cause: unknown): string {
  return cause instanceof Error ? `${cause.name}: ${cause.message.slice(0, 160)}` : "unknown";
}
