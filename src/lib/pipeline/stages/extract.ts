import { formatSegmentsForPrompt, type Part } from "../parts";
import { cleanExtraction } from "../postprocess";
import { extractionPrompt } from "../prompts";
import { extractionSchema, type Extraction } from "../schemas";
import { loadSegments, logUsage, saveExtraction, seqSet, updateRecording } from "../store";
import { AI_STEP, type StageContext } from "./context";

/** Tahap 4: ekstraksi per bagian, dengan judul bagian sebelumnya sebagai konteks berjalan. */
export async function extractParts(
  ctx: StageContext,
  partSeqs: number[],
  parts: Part[],
  extracted: Array<{ partSeq: number; data: Extraction }>,
): Promise<void> {
  const { step, db, ownerId, recordingId, job, text, handOff } = ctx;
  const titles = new Map(extracted.map((e) => [e.partSeq, e.data.judul]));
  for (const partSeq of partSeqs) {
    const part = parts[partSeq];
    const previousTitles = parts.slice(0, partSeq).flatMap((p) => titles.get(p.partSeq) ?? []);
    const title = await step.do(`ekstraksi-${part.partSeq}`, AI_STEP, async () => {
      const segments = await loadSegments(db, ownerId, recordingId, { fromSeq: part.fromSeq, toSeq: part.toSeq });
      const { system, prompt } = extractionPrompt({
        sessionType: job.sessionType,
        title: job.title,
        transcript: formatSegmentsForPrompt(segments),
        previousTitles,
        kamus: job.kamus,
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
}
