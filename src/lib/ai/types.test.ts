import { describe, expect, it } from "vitest";
import { extractionSchema } from "./types";
import { mapTextOutput, mapWhisperSegments } from "./workers-ai";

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

describe("mapWhisperSegments", () => {
  it("mengubah detik menjadi milidetik dan merapikan teks", () => {
    const segments = mapWhisperSegments({
      text: "abaikan",
      segments: [{ start: 1.25, end: 3.5, text: " Selamat pagi. " }],
    });
    expect(segments).toEqual([{ startMs: 1250, endMs: 3500, text: "Selamat pagi." }]);
  });

  it("menolak keluaran yang bentuknya salah", () => {
    expect(() => mapWhisperSegments({ segments: [{ start: "0", end: 1, text: "x" }] })).toThrow();
  });
});

describe("mapTextOutput", () => {
  it("mengambil isi balasan dari bentuk chat completion", () => {
    const text = mapTextOutput({ choices: [{ message: { role: "assistant", content: " Ringkasan.  " } }] });
    expect(text).toBe("Ringkasan.");
  });

  it("menolak balasan kosong", () => {
    expect(() => mapTextOutput({ choices: [] })).toThrow();
    expect(() => mapTextOutput({ response: "bentuk lama" })).toThrow();
  });
});
