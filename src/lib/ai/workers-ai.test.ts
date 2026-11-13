import { describe, expect, it } from "vitest";
import {
  AiProviderError,
  callModel,
  mapEmbeddings,
  mapTextOutput,
  mapWhisperSegments,
  toBase64,
  WorkersAiEmbedder,
  WorkersAiTranscriber,
  type AiRunner,
} from "./workers-ai";

function runner(reply: unknown, calls: Array<Record<string, unknown>> = []): AiRunner {
  return {
    run: async (_model, input) => {
      calls.push(input);
      return reply;
    },
  };
}

describe("toBase64", () => {
  it("benar untuk data yang lebih besar dari satu potongan", () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 31) % 256);
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
});

describe("mapWhisperSegments", () => {
  it("mengubah detik menjadi milidetik dan merapikan teks", () => {
    const segments = mapWhisperSegments({ segments: [{ start: 1.25, end: 3.5, text: " Selamat pagi. " }] });
    expect(segments).toEqual([{ startMs: 1250, endMs: 3500, text: "Selamat pagi." }]);
  });

  it("menolak balasan tanpa segments", () => {
    expect(() => mapWhisperSegments({ text: "ada teks tetapi tanpa segmen" })).toThrow();
  });

  it("menolak waktu negatif dan akhir sebelum awal", () => {
    expect(() => mapWhisperSegments({ segments: [{ start: -1, end: 2, text: "x" }] })).toThrow();
    expect(() => mapWhisperSegments({ segments: [{ start: 5, end: 2, text: "x" }] })).toThrow();
  });
});

describe("mapTextOutput", () => {
  it("mengambil isi balasan dari bentuk chat completion", () => {
    expect(mapTextOutput({ choices: [{ message: { role: "assistant", content: " Ringkasan.  " } }] })).toBe(
      "Ringkasan.",
    );
  });

  it("menolak balasan kosong dan bentuk lama", () => {
    expect(() => mapTextOutput({ choices: [] })).toThrow();
    expect(() => mapTextOutput({ response: "bentuk lama" })).toThrow();
  });
});

describe("mapEmbeddings", () => {
  it("menerima vektor yang jumlah dan dimensinya cocok", () => {
    expect(mapEmbeddings({ data: [[1, 2], [3, 4]] }, 2)).toHaveLength(2);
  });

  it("menolak jumlah vektor yang berbeda dari jumlah teks", () => {
    expect(() => mapEmbeddings({ data: [[1, 2]] }, 2)).toThrow(/jumlah vektor/);
  });

  it("menolak dimensi yang tidak seragam", () => {
    expect(() => mapEmbeddings({ data: [[1, 2], [3]] }, 2)).toThrow(/dimensi/);
  });
});

describe("callModel", () => {
  it("menandai kegagalan panggilan sebagai layak dicoba ulang", async () => {
    const ai: AiRunner = { run: async () => Promise.reject(new Error("429")) };
    const error = await callModel(ai, "m", {}, mapTextOutput).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiProviderError);
    expect(error).toMatchObject({ retryable: true, model: "m" });
  });

  it("menandai keluaran rusak sebagai tidak layak dicoba ulang", async () => {
    const error = await callModel(runner({ aneh: true }), "m", {}, mapTextOutput).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "AiProviderError", retryable: false });
  });

  it("berhenti menunggu setelah batas waktu", async () => {
    const ai: AiRunner = { run: () => new Promise(() => {}) };
    const error = await callModel(ai, "m", {}, mapTextOutput, 20).catch((e: unknown) => e);
    expect(error).toMatchObject({ retryable: true });
  });
});

describe("kelas penyedia", () => {
  it("transkripsi meneruskan bahasa dan kamus istilah", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const ai = runner({ segments: [{ start: 0, end: 1, text: "halo" }] }, calls);
    await new WorkersAiTranscriber(ai).transcribe({
      audio: new Uint8Array([1, 2, 3]),
      languageHint: "id",
      glossary: ["Musrenbang", "BUMDes"],
    });
    expect(calls[0]).toMatchObject({ audio: "AQID", language: "id", initial_prompt: "Musrenbang, BUMDes" });
  });

  it("embedding tanpa teks tidak memanggil penyedia", async () => {
    const calls: Array<Record<string, unknown>> = [];
    expect(await new WorkersAiEmbedder(runner({}, calls)).embed([])).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});
