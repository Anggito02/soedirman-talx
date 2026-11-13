import { describe, expect, it } from "vitest";
import { extractionSchema } from "./types";

const empty = { keyPoints: [], concepts: [], relations: [], quotes: [], followUps: [] };

describe("extractionSchema", () => {
  it("menerima butir yang merujuk transkrip", () => {
    const parsed = extractionSchema.parse({
      ...empty,
      keyPoints: [{ text: "Dana desa naik tahun ini.", evidence: [0, 2] }],
    });
    expect(parsed.keyPoints).toHaveLength(1);
  });

  it("menolak butir tanpa rujukan transkrip", () => {
    const result = extractionSchema.safeParse({
      ...empty,
      keyPoints: [{ text: "Klaim tanpa sumber.", evidence: [] }],
    });
    expect(result.success).toBe(false);
  });

  it("menolak jenis tindak lanjut yang tidak dikenal", () => {
    const result = extractionSchema.safeParse({
      ...empty,
      followUps: [{ kind: "gosip", text: "x", evidence: [1] }],
    });
    expect(result.success).toBe(false);
  });
});
