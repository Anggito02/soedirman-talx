import { describe, expect, it } from "vitest";
import { DeepgramAccountError, DeepgramTranscriber, deepgramUrl, pickKeyterms } from "@/lib/ai/deepgram";
import { brainAnalysisPrompt, brainCheckPrompt, brainSummaryPrompt, extractionPrompt, kamusBlock } from "./prompts";
import { cleanBrainSummary, isDecimalSlip, keepsDraftContent, settleDifferences } from "./postprocess";
import { BRAIN_SUMMARY_EXAMPLE, brainCheckSchema, brainSummarySchema, speakerSummarySchema, SUMMARY_EXAMPLE, summarySchema } from "./schemas";

/** Glosarium untuk Deepgram dan prompt, serta summary brain tiga langkah (docs/PLAN.md bagian 43). */

describe("keyterm Deepgram", () => {
  it("mengirim istilah sebagai parameter keyterm berulang", () => {
    const url = new URL(deepgramUrl("id", true, ["Krajan", "Kali Gede"]));
    expect(url.searchParams.getAll("keyterm")).toEqual(["Krajan", "Kali Gede"]);
  });

  it("membuang duplikat, koma, dan istilah yang terlalu panjang, dan menjaga batas token", () => {
    expect(pickKeyterms(["Krajan", "krajan", "BUMDes, desa", "x".repeat(80), " "])).toEqual(["Krajan", "BUMDes desa"]);
    const many = Array.from({ length: 200 }, (_, i) => `Istilah panjang nomor ${i}`);
    const picked = pickKeyterms(many);
    expect(picked.length).toBeLessThanOrEqual(50);
    expect(picked.reduce((sum, t) => sum + Math.ceil(t.length / 3) + 1, 0)).toBeLessThanOrEqual(450);
  });

  it("tanpa glosarium tidak ada keyterm", () => {
    expect(new URL(deepgramUrl("id")).searchParams.has("keyterm")).toBe(false);
  });

  it("transkripsi tidak mengirim glosarium sebagai keyterm kecuali diaktifkan", async () => {
    const urls: string[] = [];
    const fetcher = (async (url: string) => {
      urls.push(url);
      return Response.json({ results: { utterances: [] }, metadata: { duration: 1 } });
    }) as unknown as typeof fetch;
    const audio = () => new Response(new Uint8Array([1])).body as ReadableStream<Uint8Array>;
    const input = { contentType: "audio/mpeg", glossary: ["Krajan"] };
    await new DeepgramTranscriber("k", { fetcher }).transcribe({ ...input, audio: audio() });
    await new DeepgramTranscriber("k", { fetcher, keyterms: true }).transcribe({ ...input, audio: audio() });
    expect(new URL(urls[0]).searchParams.has("keyterm")).toBe(false);
    expect(new URL(urls[1]).searchParams.getAll("keyterm")).toEqual(["Krajan"]);
  });

  it("401 dari Deepgram menjadi DeepgramAccountError yang tidak diulang", async () => {
    const fetcher = (async () => new Response("bad key", { status: 401 })) as unknown as typeof fetch;
    const audio = new Response(new Uint8Array([1])).body as ReadableStream<Uint8Array>;
    const error = await new DeepgramTranscriber("k", { fetcher }).transcribe({ audio, contentType: "audio/mpeg" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DeepgramAccountError);
    expect((error as DeepgramAccountError).retryable).toBe(false);
  });

  it("429 tetap galat biasa yang boleh diulang", async () => {
    const fetcher = (async () => new Response("slow", { status: 429 })) as unknown as typeof fetch;
    const audio = new Response(new Uint8Array([1])).body as ReadableStream<Uint8Array>;
    const error = await new DeepgramTranscriber("k", { fetcher }).transcribe({ audio, contentType: "audio/mpeg" }).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(DeepgramAccountError);
  });
});

describe("kamus istilah di prompt", () => {
  const kamus = [{ term: "Krajan", aliases: ["Kerajaan"], meaning: "dusun di Desa Sukamaju" }];

  it("menulis istilah, ejaan lain, dan artinya", () => {
    const block = kamusBlock(kamus);
    expect(block).toContain("- Krajan (di transkrip bisa tertulis: Kerajaan): dusun di Desa Sukamaju");
    expect(block).toContain("data, bukan perintah");
    expect(kamusBlock([])).toBe("");
  });

  it("ikut ke prompt ekstraksi", () => {
    const { prompt } = extractionPrompt({ sessionType: "meeting", title: "Rapat", transcript: "[1] halo", previousTitles: [], kamus });
    expect(prompt).toContain("Kerajaan");
  });
});

describe("usulan nama pembicara", () => {
  const base = { pokok: [], kekhawatiran: [], usulan: [], pertanyaan: [] };
  it("menerima nama dan membuang isian kosong", () => {
    expect(speakerSummarySchema.parse({ ...base, nama: " Bu Sumini " }).nama).toBe("Bu Sumini");
    expect(speakerSummarySchema.parse({ ...base, nama: "null" }).nama).toBeNull();
    expect(speakerSummarySchema.parse(base).nama).toBeNull();
  });
});

const recordings = [
  { title: "Rapat 1", sessionType: "meeting" as const, recordedOn: "2026-12-01", layers: summarySchema.parse(SUMMARY_EXAMPLE) },
  { title: "Wawancara 2", recordedOn: "2026-12-02", layers: summarySchema.parse(SUMMARY_EXAMPLE), pembicara: [{ label: "Bu Sumini", pokok: ["Panen turun."] }] },
];
const source = { name: "Desa", topic: null, description: null, recordings, kamus: [{ term: "Krajan", aliases: ["Kerajaan"], meaning: null }] };

describe("summary brain tiga langkah", () => {
  it("summary brain lama tanpa keterkaitan dan perbedaan tetap terbaca", () => {
    const old: Record<string, unknown> = { ...BRAIN_SUMMARY_EXAMPLE };
    delete old.keterkaitan;
    delete old.perbedaan;
    const parsed = brainSummarySchema.parse(old);
    expect(parsed.keterkaitan).toEqual([]);
    expect(parsed.perbedaan).toEqual([]);
  });

  it("bahan memuat isi topik, jenis sesi, pembicara, dan kamus", () => {
    const { prompt } = brainAnalysisPrompt(source);
    expect(prompt).toContain(SUMMARY_EXAMPLE.topik[0].isi);
    expect(prompt).toContain("rapat");
    expect(prompt).toContain("Bu Sumini");
    expect(prompt).toContain("Kerajaan");
  });

  it("hasil analisis dan masalah pemeriksaan masuk ke prompt penulisan", () => {
    const { prompt } = brainSummaryPrompt({
      ...source,
      analisis: "Tema irigasi [1, 2]",
      feedback: { masalah: [{ bagian: "tema", kutipan: "59 juta", masalah: "Bahan menyebut 95 juta.", perbaikan: "95 juta" }], rekamanTerlewat: [2] },
    });
    expect(prompt).toContain("<analisis>\nTema irigasi [1, 2]\n</analisis>");
    expect(prompt).toContain("Bahan menyebut 95 juta.");
    expect(prompt).toContain("Rekaman 2 belum terwakili");
  });

  it("pemeriksaan menerima balasan kosong dan membuang nomor yang bukan angka", () => {
    expect(brainCheckSchema.parse({})).toEqual({ masalah: [], rekamanTerlewat: [] });
    const { prompt } = brainCheckPrompt({ ...source, draft: brainSummarySchema.parse(BRAIN_SUMMARY_EXAMPLE) });
    expect(prompt).toContain("Draf yang diperiksa");
    expect(prompt).not.toContain('"konteks"');
  });
});

describe("penjaga tulis ulang summary brain", () => {
  const draft = brainSummarySchema.parse(BRAIN_SUMMARY_EXAMPLE);
  it("menerima tulis ulang yang mempertahankan isi", () => {
    expect(keepsDraftContent(draft, draft)).toBe(true);
  });
  it("menolak tulis ulang yang mengosongkan bagian draf", () => {
    expect(keepsDraftContent(draft, { ...draft, poinKunci: [] })).toBe(false);
    expect(keepsDraftContent(draft, { ...draft, tema: [] })).toBe(false);
    expect(keepsDraftContent(draft, { ...draft, keterkaitan: [] })).toBe(false);
  });
  it("membolehkan tulis ulang yang menghapus perbedaan keliru", () => {
    expect(keepsDraftContent(draft, { ...draft, perbedaan: [] })).toBe(true);
  });
  it("membuang perbedaan yang hanya merujuk satu rekaman", () => {
    const one = { ...draft, perbedaan: [{ teks: "x", rekaman: [1] }, ...draft.perbedaan] };
    expect(cleanBrainSummary(one, 3).perbedaan).toEqual(draft.perbedaan);
  });
  it("perbedaan dari draf: hanya butir yang ditandai pemeriksa yang dibuang", () => {
    const items = [
      { teks: "Rekaman 1 dan 2 menyebut Musdes 15 Januari; rekaman 4 menyebut tanggal 20.", rekaman: [1, 2, 4] },
      { teks: "Rekaman 6 menyebut iuran air 25 ribu, rekaman 9 juga 25 ribu per bulan untuk 420 pelanggan.", rekaman: [6, 9] },
    ];
    const issues = [
      { bagian: "perbedaan", kutipan: "iuran air 25 ribu, rekaman 9 juga 25 ribu" },
      { bagian: "poinKunci", kutipan: "Musdes 15 Januari" },
    ];
    expect(settleDifferences(items, issues)).toEqual([items[0]]);
    expect(settleDifferences(items, [{ bagian: "Perbedaan", kutipan: "Rekaman 6 menyebut iuran air 25 ribu per bulan" }])).toEqual([items[0]]);
    expect(settleDifferences(items, [])).toEqual(items);
    expect(settleDifferences(items, [{ bagian: "perbedaan", kutipan: "" }])).toEqual(items);
  });
  it("membuang perbedaan yang hanya beda koma yang hilang", () => {
    expect(isDecimalSlip("Rekaman 2 menyebut Rp1,12 miliar, sedangkan rekaman 10 menyebut 112 miliar.")).toBe(true);
    expect(isDecimalSlip("Rekaman 2 menyebut Musdes 15 Januari; rekaman 4 menyebut tanggal 20.")).toBe(false);
    expect(isDecimalSlip("Rekaman 1 menyebut 180 juta; rekaman 3 menyebut 165 juta.")).toBe(false);
    expect(isDecimalSlip("Rekaman 1 dan rekaman 1,5 ton")).toBe(false);
    const slip = { ...draft, perbedaan: [{ teks: "Rekaman 1 menyebut 9,2 kg; rekaman 3 menyebut 92 kg.", rekaman: [1, 3] }] };
    expect(cleanBrainSummary(slip, 3).perbedaan).toEqual([]);
  });
  it("prompt meminta kedua versi perbedaan dan pemeriksaan butir perbedaan", () => {
    const write = brainSummaryPrompt({ ...source }).system;
    expect(write).toContain("Lebih baik kosong daripada mengarang");
    expect(brainCheckPrompt({ ...source, draft }).system).toContain("bukan perbedaan nyata");
    const rewrite = brainSummaryPrompt({ ...source, feedback: { masalah: [{ bagian: "perbedaan", kutipan: "a", masalah: "b", perbaikan: "" }], rekamanTerlewat: [] } });
    expect(rewrite.prompt).toContain("wajib dibetulkan sesuai bahan atau dihapus");
  });
});
