import { describe, expect, it } from "vitest";
import type { JsonGenerator, JsonRequest, JsonResult } from "@/lib/ai/types";
import { qualitySchema, summarySchema, type Extraction, type QualityReport, type SummaryLayers } from "./schemas";
import { summarizeWithCheck, type StageUsage } from "./summarize";

const extraction: Extraction = {
  judul: "Jalan",
  poinKunci: [{ teks: "Jalan rusak.", sumber: [1] }],
  konsep: [],
  hubungan: [],
  kutipan: [],
  tindakLanjut: [],
};
const summary = (inti: string): SummaryLayers => ({
  inti,
  poinKunci: [{ teks: "Jalan rusak.", sumber: [1] }],
  topik: [{ judul: "Jalan", isi: "Jalan rusak.", sumber: [1] }],
  peta: { konsep: [], hubungan: [] },
  tindakLanjut: [],
});

/** Generator palsu: membalas berurutan sesuai skema yang diminta. */
function fake(summaries: SummaryLayers[], checks: QualityReport[]): JsonGenerator & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async generate<T>(request: JsonRequest<T>): Promise<JsonResult<T>> {
      const isSummary = request.schema === (summarySchema as unknown);
      calls.push(isSummary ? "summary" : request.schema === (qualitySchema as unknown) ? "periksa" : "lain");
      const data = isSummary ? summaries.shift() : checks.shift();
      return { data: request.schema.parse(data), model: "uji", usage: { outputTokens: 1 } };
    },
  };
}

const input = (generator: JsonGenerator, usages: StageUsage[]) =>
  summarizeWithCheck(generator, {
    base: { sessionType: "meeting", title: "Rapat", durationText: "01:00", context: { summary: null }, parts: [] },
    extracted: [{ partSeq: 0, startMs: 0, data: extraction }],
    transcript: new Map([[1, "jalan rusak"]]),
    validSeqs: new Set([1]),
    onUsage: async (entry) => {
      usages.push(entry);
    },
  });

describe("summary dengan pemeriksaan mutu", () => {
  it("tanpa masalah: satu summary, satu pemeriksaan, tidak ditulis ulang", async () => {
    const usages: StageUsage[] = [];
    const generator = fake([summary("Inti.")], [{ skorMudahDipahami: 5, masalah: [] }]);
    const result = await input(generator, usages);
    expect(generator.calls).toEqual(["summary", "periksa"]);
    expect(result.rewritten).toBe(false);
    expect(usages.map((u) => u.stage)).toEqual(["summary", "periksa-mutu"]);
  });

  it("ada masalah: ditulis ulang sekali lalu diperiksa lagi", async () => {
    const usages: StageUsage[] = [];
    const generator = fake(
      [summary("Lama."), summary("Baru.")],
      [
        { skorMudahDipahami: 4, masalah: [{ jenis: "tidak_didukung", butir: "x", alasan: "y" }] },
        { skorMudahDipahami: 5, masalah: [] },
      ],
    );
    const result = await input(generator, usages);
    expect(generator.calls).toEqual(["summary", "periksa", "summary", "periksa"]);
    expect(result.rewritten).toBe(true);
    expect(result.layers.inti).toBe("Baru.");
    expect(result.quality.skorMudahDipahami).toBe(5);
    expect(usages.map((u) => u.stage)).toEqual(["summary", "periksa-mutu", "tulis-ulang", "periksa-mutu"]);
  });
});
