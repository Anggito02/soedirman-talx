import { RESUMMARY_DONE } from "../chain";
import { buildKhusus, hasFormat, saveKhusus } from "../format";
import { formatTime } from "../parts";
import { PROMPT_VERSION } from "../prompts";
import {
  loadExtractions,
  loadSegments,
  loadSegmentSeqs,
  loadSummaryLayers,
  logUsage,
  saveSummary,
  seqSet,
  updateRecording,
} from "../store";
import { summarizeWithCheck } from "../summarize";
import { baseSummaryContext } from "../summary-context";
import { AI_STEP, LONG_AI_STEP, type StageContext } from "./context";

/** Tahap 6 dan 7: summary, pemeriksaan mutu, dan satu kali tulis ulang bila perlu. */
export async function summarizeRecording(ctx: StageContext): Promise<void> {
  const { step, db, ownerId, recordingId, params, job, text, handOff } = ctx;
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
        kamus: job.kamus,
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
}

/**
 * Tahap 6b: bagian khusus per jenis sesi (docs/PLAN.md bagian 23). Kegagalannya tidak menggagalkan rekaman; unit ini
 * dilewati di sisa rantai dan pemilik bisa menyusunnya lagi dari halaman rekaman.
 */
export async function buildSessionFormat(ctx: StageContext): Promise<void> {
  const { step, db, ownerId, recordingId, params, job, text, handOff } = ctx;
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
        const built = await buildKhusus(text, { sessionType, title: job.title, parts: all, summary: layers, validSeqs, kamus: job.kamus });
        await logUsage(db, ownerId, { recordingId, stage: "format-jenis", model: built.model, usage: built.usage });
        await saveKhusus(db, ownerId, { recordingId, brainId: job.mainBrainId }, built.khusus);
      });
      ok = true;
    } catch (cause) {
      console.error("bagian khusus gagal disusun", recordingId, cause);
    }
  }
  await handOff(ok ? {} : { skipped: [...(params.skipped ?? []), "format"] });
}
