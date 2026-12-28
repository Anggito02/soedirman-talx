import { describe, expect, it } from "vitest";
import { cleanScript } from "@/lib/pipeline/recap-script";
import { placeStreamSegments } from "@/lib/pipeline/parts";
import { cleanSpeakerSummary } from "@/lib/pipeline/postprocess";
import { encodePcm16, encodeWav, wavHeader } from "@/lib/audio/wav";
import { sliceAcross } from "./range";
import { mergeRanges, namesOf, speakerName, withSpeakerNames } from "./speakers";

describe("nama pembicara", () => {
  const names = namesOf([
    { speaker: 0, name: "Pak Kades" },
    { speaker: 1, name: null },
  ]);

  it("memakai nama dari pengguna atau label bawaan", () => {
    expect(speakerName(names, 0)).toBe("Pak Kades");
    expect(speakerName(names, 1)).toBe("Pembicara 2");
  });

  it("mengganti label bawaan di teks AI, tetapi tidak label tanpa nama atau angka lain", () => {
    expect(withSpeakerNames("Pembicara 1 mengusulkan cor. Pembicara 2 setuju. Pembicara 12 diam.", names)).toBe(
      "Pak Kades mengusulkan cor. Pembicara 2 setuju. Pembicara 12 diam.",
    );
  });
});

describe("transkrip satu aliran", () => {
  it("memberi nomor urut dan potongan asal tiap segmen", () => {
    const chunks = [
      { seq: 0, startMs: 0 },
      { seq: 1, startMs: 300_000 },
    ];
    const placed = placeStreamSegments(chunks, [
      { startMs: 1_000, endMs: 2_000, text: "a", confidence: 0.9, speaker: 0 },
      { startMs: 301_000, endMs: 302_000, text: "b", confidence: 0.3, speaker: 1 },
    ]);
    expect(placed.map((s) => [s.seq, s.chunkSeq, s.speaker, s.isUncertain])).toEqual([
      [0, 0, 0, false],
      [1, 1, 1, true],
    ]);
  });
});

describe("ringkasan pembicara", () => {
  it("hanya menyisakan butir yang bersumber dari ucapan orang itu", () => {
    const cleaned = cleanSpeakerSummary(
      {
        nama: null,
        pokok: [
          { teks: "Jalan rusak.", sumber: [1] },
          { teks: "Dari orang lain.", sumber: [9] },
        ],
        kekhawatiran: [],
        usulan: [{ teks: "Cor 150 meter.", sumber: [1, 9] }],
        pertanyaan: [],
      },
      new Set([1, 2]),
    );
    expect(cleaned.pokok).toEqual([{ teks: "Jalan rusak.", sumber: [1] }]);
    expect(cleaned.usulan).toEqual([{ teks: "Cor 150 meter.", sumber: [1] }]);
  });
});

describe("naskah rekap", () => {
  it("membuang penanda sumber, simbol, dan paragraf kosong", () => {
    expect(cleanScript({ paragraf: ["**Pertama**, jalan rusak [4].", "  ", "Selesai."] })).toEqual({
      paragraf: ["Pertama, jalan rusak.", "Selesai."],
    });
  });
});

describe("rentang pemutaran", () => {
  it("menggabungkan ucapan yang berdekatan", () => {
    expect(
      mergeRanges([
        { startMs: 5_000, endMs: 6_000 },
        { startMs: 0, endMs: 1_000 },
        { startMs: 1_500, endMs: 3_000 },
      ]),
    ).toEqual([
      { startMs: 0, endMs: 3_000 },
      { startMs: 5_000, endMs: 6_000 },
    ]);
  });
});

describe("berkas dari beberapa objek", () => {
  it("membagi rentang byte ke objek-objeknya", () => {
    expect(sliceAcross([10, 10, 10], 5, 24)).toEqual([
      { index: 0, offset: 5, length: 5 },
      { index: 1, offset: 0, length: 10 },
      { index: 2, offset: 0, length: 5 },
    ]);
    expect(sliceAcross([10, 10], 12, 13)).toEqual([{ index: 1, offset: 2, length: 2 }]);
  });

  it("kepala WAV dan PCM yang disambung sama dengan WAV utuh", () => {
    const samples = new Float32Array([0, 0.25, -0.5, 1]);
    const joined = new Uint8Array([...wavHeader(4, 16_000), ...encodePcm16(samples.subarray(0, 2)), ...encodePcm16(samples.subarray(2))]);
    expect(joined).toEqual(encodeWav(samples, 16_000));
  });
});
