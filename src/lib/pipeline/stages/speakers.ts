import { countWords, formatSegmentsForPrompt, speakerLabel } from "../parts";
import { cleanSpeakerSummary } from "../postprocess";
import { speakerPrompt } from "../prompts";
import { speakerSummarySchema } from "../schemas";
import { loadSegments, loadSpeakers, logUsage, saveSpeakerSummary, seqSet, updateRecording } from "../store";
import { AI_STEP, DB_STEP, type StageContext } from "./context";

/** Batas pembicara yang dirangkum per rekaman. */
const MAX_SUMMARIZED_SPEAKERS = 8;
/** Pembicara yang ucapannya sesedikit ini tidak dirangkum tersendiri. */
const MIN_SPEAKER_WORDS = 25;
/** Ucapan satu pembicara dipotong sepanjang ini sebelum dirangkum, supaya instruksi tidak terlalu panjang. */
const MAX_SPEAKER_WORDS = 7_000;

/** Pembicara yang cukup banyak bicara untuk dirangkum (docs/PLAN.md bagian 19), berurutan menurut nomornya. */
export async function listSpeakersToSummarize(ctx: StageContext): Promise<number[]> {
  const { step, db, ownerId, recordingId } = ctx;
  return step.do("daftar-pembicara", DB_STEP, async () => {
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
}

/** Ringkasan per pembicara, beberapa pembicara per instance. */
export async function summarizeSpeakers(ctx: StageContext, speakers: number[]): Promise<void> {
  const { step, db, ownerId, recordingId, params, job, text, handOff } = ctx;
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
      const result = await text.generate({
        ...speakerPrompt({
          sessionType: job.sessionType,
          title: job.title,
          speaker: speakerLabel(speaker),
          transcript: formatSegmentsForPrompt(included.map((s) => ({ ...s, speaker: null }))),
          kamus: job.kamus,
        }),
        schema: speakerSummarySchema,
        maxTokens: 3000,
      });
      await logUsage(db, ownerId, { recordingId, stage: "pembicara", model: result.model, usage: result.usage });
      await saveSpeakerSummary(db, ownerId, recordingId, speaker, cleanSpeakerSummary(result.data, seqSet(included)));
    });
  }
  await handOff({ speakersDone: [...(params.speakersDone ?? []), ...speakers] });
}
