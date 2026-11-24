import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AI_QUOTA_MESSAGE,
  AiProviderError,
  callModel,
  extractJson,
  mapEmbeddings,
  mapTextOutput,
  mapUsage,
  mapWhisperOutput,
  toResponseSchema,
  WorkersAiEmbedder,
  WorkersAiJsonGenerator,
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

const chat = (content: string, usage?: Record<string, number>) => ({
  choices: [{ message: { role: "assistant", content } }],
  ...(usage ? { usage } : {}),
});

describe("mapWhisperOutput", () => {
  it("mengubah detik menjadi milidetik, menyimpan keyakinan, dan durasi", () => {
    const out = mapWhisperOutput({
      transcription_info: { duration: 18.13 },
      segments: [{ start: 1.25, end: 3.5, text: " Selamat pagi. ", avg_logprob: -0.2, no_speech_prob: 0.01 }],
    });
    expect(out).toEqual({
      durationMs: 18130,
      segments: [{ startMs: 1250, endMs: 3500, text: "Selamat pagi.", avgLogprob: -0.2, noSpeechProb: 0.01 }],
    });
  });

  it("menerima audio tanpa ucapan sebagai daftar segmen kosong", () => {
    expect(mapWhisperOutput({ segments: [] })).toEqual({ segments: [], durationMs: null });
  });

  it("membuang segmen yang teksnya kosong", () => {
    expect(mapWhisperOutput({ segments: [{ start: 0, end: 1, text: "  " }] }).segments).toEqual([]);
  });

  it("menolak balasan tanpa segments, waktu negatif, dan akhir sebelum awal", () => {
    expect(() => mapWhisperOutput({ text: "ada teks tetapi tanpa segmen" })).toThrow();
    expect(() => mapWhisperOutput({ segments: [{ start: -1, end: 2, text: "x" }] })).toThrow();
    expect(() => mapWhisperOutput({ segments: [{ start: 5, end: 2, text: "x" }] })).toThrow();
  });
});

describe("mapTextOutput dan mapUsage", () => {
  it("mengambil isi balasan dan pemakaian dari bentuk chat completion", () => {
    const out = chat(" Ringkasan.  ", { neurons: 12.5, prompt_tokens: 100, completion_tokens: 20 });
    expect(mapTextOutput(out)).toBe("Ringkasan.");
    expect(mapUsage(out)).toEqual({ neurons: 12.5, inputTokens: 100, outputTokens: 20 });
  });

  it("menolak balasan kosong dan bentuk lama", () => {
    expect(() => mapTextOutput({ choices: [] })).toThrow();
    expect(() => mapTextOutput({ response: "bentuk lama" })).toThrow();
  });

  it("pemakaian yang tidak ada menjadi kosong, bukan galat", () => {
    expect(mapUsage({})).toEqual({ neurons: undefined, inputTokens: undefined, outputTokens: undefined });
  });
});

describe("extractJson", () => {
  it("membaca JSON polos, berpagar, dan berawalan teks", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson('Berikut hasilnya:\n[{"a":3}]')).toEqual([{ a: 3 }]);
  });

  it("mengabaikan teks sesudah objek lengkap; kurung di dalam string tidak dihitung", () => {
    const reply = String.raw`{"a":"x } \" ]","b":[1,{"c":2}]} Catatan tambahan: {"lain":true}`;
    expect(extractJson(reply)).toEqual({ a: 'x } " ]', b: [1, { c: 2 }] });
    expect(() => extractJson('{"a":1')).toThrow();
  });

  it("menolak balasan tanpa JSON", () => {
    expect(() => extractJson("maaf, saya tidak bisa")).toThrow(/tidak berisi JSON/);
  });
});

describe("toResponseSchema", () => {
  it("menurunkan skema JSON dari Zod tanpa properti $schema", () => {
    const schema = toResponseSchema(z.object({ judul: z.string() }));
    expect(schema.$schema).toBeUndefined();
    expect(schema).toMatchObject({ type: "object", properties: { judul: { type: "string" } } });
  });
});

describe("mapEmbeddings", () => {
  it("menerima vektor yang jumlah dan dimensinya cocok", () => {
    expect(mapEmbeddings({ data: [[1, 2], [3, 4]] }, 2)).toHaveLength(2);
  });

  it("menolak jumlah vektor berbeda dan dimensi tidak seragam", () => {
    expect(() => mapEmbeddings({ data: [[1, 2]] }, 2)).toThrow(/jumlah vektor/);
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

  it("jatah harian habis: pesan khas dan tidak dicoba ulang", async () => {
    const ai: AiRunner = {
      run: async () => Promise.reject(new Error("4006: you have used up your daily free allocation of 10,000 neurons")),
    };
    const error = await callModel(ai, "m", {}, mapTextOutput).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "AiProviderError", message: AI_QUOTA_MESSAGE, retryable: false });
  });

  it("berhenti menunggu setelah batas waktu", async () => {
    const ai: AiRunner = { run: () => new Promise(() => {}) };
    const error = await callModel(ai, "m", {}, mapTextOutput, 20).catch((e: unknown) => e);
    expect(error).toMatchObject({ retryable: true });
  });
});

describe("kelas penyedia", () => {
  it("transkripsi mengalirkan audio dan meneruskan bahasa serta kamus istilah", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const ai = runner({ segments: [{ start: 0, end: 1, text: "halo" }] }, calls);
    const audio = new Response(new Uint8Array([1, 2, 3])).body as ReadableStream<Uint8Array>;
    const out = await new WorkersAiTranscriber(ai).transcribe({
      audio,
      contentType: "audio/webm",
      languageHint: "id",
      glossary: ["Musrenbang", "BUMDes"],
    });
    expect(out.segments).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      audio: { body: audio, contentType: "audio/webm" },
      vad_filter: true,
      language: "id",
      initial_prompt: "Musrenbang, BUMDes",
    });
  });

  it("generator JSON memvalidasi balasan dan mengembalikan pemakaian", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const ai = runner(chat('```json\n{"judul":"Rapat"}\n```', { neurons: 3 }), calls);
    const out = await new WorkersAiJsonGenerator(ai, "model-uji").generate({
      system: "s",
      prompt: "p",
      schema: z.object({ judul: z.string() }),
    });
    expect(out).toEqual({ data: { judul: "Rapat" }, usage: { neurons: 3 }, model: "model-uji" });
    expect(calls[0]).toMatchObject({ messages: [{ role: "system", content: "s" }, { role: "user", content: "p" }] });
  });

  it("generator JSON menolak balasan yang tidak sesuai skema", async () => {
    const ai = runner(chat('{"judul": 5}'));
    const error = await new WorkersAiJsonGenerator(ai)
      .generate({ system: "s", prompt: "p", schema: z.object({ judul: z.string() }) })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "AiProviderError", retryable: false });
  });

  it("embedding tanpa teks tidak memanggil penyedia", async () => {
    const calls: Array<Record<string, unknown>> = [];
    expect(await new WorkersAiEmbedder(runner({}, calls)).embed([])).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});
