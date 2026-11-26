import { describe, expect, it } from "vitest";
import {
  CHUNKS_PER_HOP,
  continuation,
  nextInstanceId,
  nextSpeakerUnit,
  nextUnitBeforeSpeakers,
  PARTS_PER_HOP,
  RESUMMARY_DONE,
  waitsForSummaryRequest,
  type ChainInput,
} from "./chain";

const base: ChainInput = {
  layout: "stream",
  chunkSeqs: [0, 1, 2],
  segmentCount: 764,
  transcribedChunks: [0, 1, 2],
  partCount: 6,
  extractedParts: [0, 1, 2, 3, 4, 5],
  hasSummary: false,
  hasKhusus: false,
  formatApplicable: true,
  params: { recordingId: "r", ownerId: "u" },
};

describe("alur pemrosesan berantai", () => {
  it("rekaman 53 menit yang macet di summary: transkrip dan ekstraksi dilewati, langsung ke summary", () => {
    expect(nextUnitBeforeSpeakers(base)).toEqual({ kind: "summary" });
  });

  it("transkrip satu aliran yang belum ada: transkripsi lebih dulu", () => {
    expect(nextUnitBeforeSpeakers({ ...base, segmentCount: 0, transcribedChunks: [], partCount: null, extractedParts: [] })).toEqual({
      kind: "transcribe-stream",
    });
  });

  it("potongan berdiri sendiri: paling banyak CHUNKS_PER_HOP per instance, yang sudah ditranskripsi dilewati", () => {
    const chunkSeqs = Array.from({ length: 20 }, (_, i) => i);
    const first = nextUnitBeforeSpeakers({ ...base, layout: "standalone", chunkSeqs, transcribedChunks: [0, 1], partCount: null, extractedParts: [] });
    expect(first).toEqual({ kind: "transcribe-chunks", chunkSeqs: [2, 3, 4, 5, 6, 7] });
    expect(first?.kind === "transcribe-chunks" && first.chunkSeqs.length).toBe(CHUNKS_PER_HOP);
    // Potongan tanpa ucapan (tidak punya segmen) tetap dianggap selesai lewat chunksDone, jadi tidak diulang terus.
    const later = nextUnitBeforeSpeakers({
      ...base,
      layout: "standalone",
      chunkSeqs,
      transcribedChunks: [0, 1, 3],
      params: { ...base.params, chunksDone: [2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19] },
      extractedParts: [],
    });
    expect(later).toEqual({ kind: "extract", partSeqs: [0, 1, 2] });
  });

  it("ekstraksi paling banyak PARTS_PER_HOP bagian, mulai dari yang belum ada", () => {
    expect(nextUnitBeforeSpeakers({ ...base, extractedParts: [0, 2] })).toEqual({ kind: "extract", partSeqs: [1, 3, 4] });
    expect(PARTS_PER_HOP).toBe(3);
  });

  it("bagian khusus disusun sekali; bila gagal dilewati di sisa rantai", () => {
    expect(nextUnitBeforeSpeakers({ ...base, hasSummary: true })).toEqual({ kind: "format" });
    expect(nextUnitBeforeSpeakers({ ...base, hasSummary: true, hasKhusus: true })).toBeNull();
    expect(nextUnitBeforeSpeakers({ ...base, hasSummary: true, params: { ...base.params, skipped: ["format"] } })).toBeNull();
    expect(nextUnitBeforeSpeakers({ ...base, hasSummary: true, formatApplicable: false })).toBeNull();
  });

  it("pembicara dirangkum bertahap lalu selesai", () => {
    expect(nextSpeakerUnit([1, 2, 3, 4], base.params)).toEqual({ kind: "speakers", speakers: [1, 2, 3] });
    expect(nextSpeakerUnit([1, 2, 3, 4], { ...base.params, speakersDone: [1, 2, 3] })).toEqual({ kind: "speakers", speakers: [4] });
    expect(nextSpeakerUnit([1, 2], { ...base.params, speakersDone: [1, 2] })).toEqual({ kind: "finish" });
  });

  it("instance lanjutan membawa kemajuan rantai dan menaikkan nomor hop", () => {
    expect(continuation({ ...base.params, hop: 4, speakersDone: [1], chainId: "r-1" }, "r-1-h4", { skipped: ["format"] })).toEqual({
      recordingId: "r",
      ownerId: "u",
      hop: 5,
      chainId: "r-1",
      chunksDone: [],
      speakersDone: [1],
      skipped: ["format"],
    });
  });

  it("id instance lanjutan pasti per hop dan berbeda antarrantai", () => {
    // Instance pertama menjadi dasar id seluruh rantainya.
    const first = { ...base.params };
    expect(nextInstanceId(first, "r-1000")).toBe("r-1000-h1");
    const second = continuation(first, "r-1000");
    expect(second.chainId).toBe("r-1000");
    // Langkah yang diulang menghasilkan id yang sama.
    expect(nextInstanceId(second, "r-1000-h1")).toBe("r-1000-h2");
    expect(nextInstanceId(second, "r-1000-h1")).toBe("r-1000-h2");
    // "Proses ulang" memulai rantai baru dengan instance pertama lain.
    expect(nextInstanceId(first, "r-2000")).toBe("r-2000-h1");
    // Rantai lama yang dimulai sebelum `chainId` ada tetap mendapat id unik.
    expect(nextInstanceId({ ...base.params, hop: 4 }, "r-1500")).toBe("r-1500-h5");
  });
});

describe("titik henti Transkrip siap (bagian 29)", () => {
  const notRequested = { summaryRequested: false, hasSummary: false };

  it("transkripsi tetap berjalan walau summary belum diminta", () => {
    expect(waitsForSummaryRequest({ kind: "transcribe-stream" }, notRequested)).toBe(false);
    expect(waitsForSummaryRequest({ kind: "transcribe-chunks" }, notRequested)).toBe(false);
  });

  it("ekstraksi dan summary menunggu tombol bila summary belum diminta", () => {
    expect(waitsForSummaryRequest({ kind: "extract" }, notRequested)).toBe(true);
    expect(waitsForSummaryRequest({ kind: "summary" }, notRequested)).toBe(true);
  });

  it("summary yang sudah diminta tidak tertahan", () => {
    expect(waitsForSummaryRequest({ kind: "extract" }, { summaryRequested: true, hasSummary: false })).toBe(false);
  });

  it("rekaman yang sudah punya summary tidak tertahan, mis. tahap pembicara saat diproses ulang", () => {
    expect(waitsForSummaryRequest({ kind: "format" }, { summaryRequested: false, hasSummary: true })).toBe(false);
    expect(waitsForSummaryRequest(null, { summaryRequested: false, hasSummary: true })).toBe(false);
  });
});

describe("susun ulang summary (bagian 30)", () => {
  const withSummary = { ...base, hasSummary: true, hasKhusus: true };

  it("summary disusun lagi walau sudah ada, memakai ekstraksi yang tersimpan", () => {
    expect(nextUnitBeforeSpeakers(withSummary)).toBeNull();
    expect(nextUnitBeforeSpeakers({ ...withSummary, params: { ...base.params, resummarize: true } })).toEqual({ kind: "summary" });
  });

  it("penanda susun ulang ikut ke instance lanjutan sampai dimatikan", () => {
    const next = continuation({ ...base.params, resummarize: true }, "r-1");
    expect(next.resummarize).toBe(true);
    expect(continuation(next, "r-1-h1", { resummarize: false }).resummarize).toBe(false);
  });

  it("setelah summary baru tersimpan, ringkasan pembicara dilewati", () => {
    expect(nextSpeakerUnit([1, 2], { ...base.params, skipped: [RESUMMARY_DONE] })).toEqual({ kind: "finish" });
  });
});
