import type { AiUsage, JsonGenerator } from "@/lib/ai/types";
import { cleanSummary, coverageGaps } from "./postprocess";
import { qualityPrompt, summaryPrompt } from "./prompts";
import { qualitySchema, summarySchema, type Extraction, type QualityReport, type SummaryLayers } from "./schemas";

/**
 * Tahap 6 dan 7 (docs/PLAN.md bagian 8): summary, pemeriksaan mutu, dan satu kali tulis ulang bila perlu.
 * Dipakai alur pemrosesan rekaman dan skrip set uji (bagian 24), supaya keduanya menjalankan langkah yang sama.
 */

export interface StageUsage {
  stage: "summary" | "periksa-mutu" | "tulis-ulang";
  model: string;
  usage: AiUsage;
}

export interface SummarizeResult {
  layers: SummaryLayers;
  quality: QualityReport;
  dropped: number;
  rewritten: boolean;
  /** Model summary pertama; disimpan bersama summary. */
  model: string;
  usages: StageUsage[];
}

export async function summarizeWithCheck(
  generator: JsonGenerator,
  input: {
    base: Omit<Parameters<typeof summaryPrompt>[0], "feedback">;
    extracted: Array<{ partSeq: number; startMs: number; data: Extraction }>;
    transcript: ReadonlyMap<number, string>;
    validSeqs: ReadonlySet<number>;
    /** Dipanggil segera setelah tiap panggilan AI, supaya biaya tetap tercatat walau langkah berikutnya gagal. */
    onUsage?: (entry: StageUsage) => Promise<void>;
  },
): Promise<SummarizeResult> {
  const { base, extracted, transcript, validSeqs, onUsage } = input;
  const usages: StageUsage[] = [];
  const record = async (entry: StageUsage) => {
    usages.push(entry);
    await onUsage?.(entry);
  };
  const check = async (layers: SummaryLayers) => {
    const result = await generator.generate({
      ...qualityPrompt({ parts: extracted, summary: layers, transcript, kamus: base.kamus }),
      schema: qualitySchema,
      maxTokens: 2000,
    });
    await record({ stage: "periksa-mutu", model: result.model, usage: result.usage });
    return result.data;
  };

  const first = await generator.generate({ ...summaryPrompt(base), schema: summarySchema, maxTokens: 6000 });
  await record({ stage: "summary", model: first.model, usage: first.usage });
  let cleaned = cleanSummary(first.data, validSeqs);
  let quality = await check(cleaned.layers);
  // Masalah dari pemeriksa AI ditambah celah kelengkapan yang dihitung pasti.
  const serious = [
    ...quality.masalah.filter((m) => m.jenis !== "sulit_dipahami" || quality.skorMudahDipahami < 4),
    ...coverageGaps(extracted, cleaned.layers),
  ];
  let rewritten = false;
  if (serious.length > 0) {
    const second = await generator.generate({ ...summaryPrompt({ ...base, feedback: serious }), schema: summarySchema, maxTokens: 6000 });
    await record({ stage: "tulis-ulang", model: second.model, usage: second.usage });
    cleaned = cleanSummary(second.data, validSeqs);
    rewritten = true;
    const recheck = await check(cleaned.layers);
    quality = { ...recheck, masalah: [...recheck.masalah, ...coverageGaps(extracted, cleaned.layers)] };
  }
  return { layers: cleaned.layers, quality, dropped: cleaned.dropped, rewritten, model: first.model, usages };
}
