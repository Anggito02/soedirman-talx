import { describe, expect, it } from "vitest";
import {
  CHUNK_OVERLAP_MS,
  formatSegmentsForPrompt,
  formatTime,
  placeChunkSegments,
  SEQ_PER_CHUNK,
  splitIntoParts,
} from "./parts";
import { cleanExtraction, cleanSummary, keepSupported } from "./postprocess";

describe("placeChunkSegments", () => {
  it("menggeser waktu ke lini waktu rekaman dan memberi nomor berurutan per potongan", () => {
    const out = placeChunkSegments({ seq: 2, startMs: 600_000 }, undefined, [
      { startMs: 5_000, endMs: 8_000, text: "satu" },
      { startMs: 8_000, endMs: 9_000, text: "dua", avgLogprob: -1.2 },
    ]);
    expect(out.map((s) => [s.seq, s.startMs, s.endMs, s.isUncertain])).toEqual([
      [2 * SEQ_PER_CHUNK, 605_000, 608_000, false],
      [2 * SEQ_PER_CHUNK + 1, 608_000, 609_000, true],
    ]);
  });

  it("setiap ucapan di daerah tumpang-tindih dihitung tepat satu kali", () => {
    // Potongan 0 mulai 0, potongan 1 mulai 298 detik (tumpang-tindih 2 detik dengan akhir potongan 0).
    const c0 = { seq: 0, startMs: 0, endMs: 300_000 };
    const c1 = { seq: 1, startMs: 298_000, endMs: 598_000 };
    const midOverlap = c1.startMs + CHUNK_OVERLAP_MS / 2;
    const fromC0 = placeChunkSegments(c0, c1, [
      { startMs: 297_000, endMs: 298_500, text: "sebelum tengah" },
      { startMs: 299_200, endMs: 300_000, text: "sesudah tengah" },
    ]);
    const fromC1 = placeChunkSegments(
      c1,
      undefined,
      [
        { startMs: 0, endMs: 500, text: "sebelum tengah" },
        { startMs: 1_200, endMs: 2_000, text: "sesudah tengah" },
      ],
      c0,
    );
    const all = [...fromC0, ...fromC1].map((s) => s.text);
    expect(all).toEqual(["sebelum tengah", "sesudah tengah"]);
    expect(fromC0.every((s) => s.startMs < midOverlap)).toBe(true);
    expect(fromC1.every((s) => s.startMs >= midOverlap)).toBe(true);
  });

  it("file yang digabung tanpa tumpang-tindih tidak kehilangan ucapan di awal file berikutnya", () => {
    const f0 = { seq: 0, startMs: 0, endMs: 60_000 };
    const f1 = { seq: 1, startMs: 60_000, endMs: 120_000 };
    const fromF1 = placeChunkSegments(f1, undefined, [{ startMs: 200, endMs: 900, text: "halo" }], f0);
    expect(fromF1.map((s) => s.startMs)).toEqual([60_200]);
  });

  it("membuang segmen yang kemungkinan bukan ucapan", () => {
    const out = placeChunkSegments({ seq: 0, startMs: 0 }, undefined, [
      { startMs: 0, endMs: 1_000, text: "Terima kasih.", noSpeechProb: 0.95 },
    ]);
    expect(out).toEqual([]);
  });
});

describe("splitIntoParts", () => {
  const seg = (seq: number, startMin: number, words: number) => ({
    seq,
    startMs: startMin * 60_000,
    endMs: startMin * 60_000 + 50_000,
    text: Array.from({ length: words }, () => "kata").join(" "),
  });

  it("memotong saat jumlah kata melewati batas, tanpa memecah segmen", () => {
    const parts = splitIntoParts([seg(0, 0, 60), seg(1, 1, 60), seg(2, 2, 60)], { maxWords: 100, maxMs: 3_600_000 });
    expect(parts.map((p) => [p.fromSeq, p.toSeq])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
  });

  it("memotong saat durasi bagian melewati batas", () => {
    const parts = splitIntoParts([seg(0, 0, 5), seg(1, 6, 5), seg(2, 12, 5)], { maxWords: 10_000, maxMs: 10 * 60_000 });
    expect(parts.map((p) => [p.fromSeq, p.toSeq])).toEqual([
      [0, 1],
      [2, 2],
    ]);
  });

  it("transkrip kosong menghasilkan nol bagian", () => {
    expect(splitIntoParts([])).toEqual([]);
  });
});

describe("format", () => {
  it("menulis waktu sebagai mm:ss atau j:mm:ss", () => {
    expect(formatTime(65_000)).toBe("01:05");
    expect(formatTime(3_725_000)).toBe("1:02:05");
  });

  it("menandai segmen ragu di instruksi", () => {
    expect(formatSegmentsForPrompt([{ seq: 3, startMs: 61_000, endMs: 62_000, text: "halo", isUncertain: true }])).toBe(
      "[3] (01:01) (ragu) halo",
    );
  });
});

describe("postprocess", () => {
  const valid = new Set([1, 2, 3]);

  it("membuang butir tanpa sumber yang sah dan nomor sumber yang tidak ada", () => {
    expect(
      keepSupported(
        [
          { teks: "a", sumber: [1, 99] },
          { teks: "b", sumber: [99] },
          { teks: "c", sumber: [] },
        ],
        valid,
      ),
    ).toEqual([{ teks: "a", sumber: [1] }]);
  });

  it("ekstraksi hanya menyimpan hubungan antarkonsep yang ada", () => {
    const out = cleanExtraction(
      {
        judul: "Jalan dusun",
        poinKunci: [{ teks: "Jalan rusak", sumber: [1] }],
        konsep: [
          { nama: "Dana desa", definisi: "Anggaran desa", sumber: [2] },
          { nama: "Jalan dusun", definisi: "Jalan di Krajan", sumber: [1] },
        ],
        hubungan: [
          { dari: "jalan dusun", ke: "Dana desa", label: "dibiayai", sumber: [2] },
          { dari: "Jalan dusun", ke: "Kabupaten", label: "diusulkan", sumber: [3] },
        ],
        kutipan: [],
        tindakLanjut: [{ jenis: "tugas", teks: "RT mendata warga", sumber: [3] }],
      },
      valid,
    );
    expect(out.hubungan.map((h) => h.ke)).toEqual(["Dana desa"]);
    expect(out.tindakLanjut).toHaveLength(1);
  });

  it("summary menghitung butir yang dibuang dan merapikan peta", () => {
    const { layers, dropped } = cleanSummary(
      {
        inti: " Rapat memutuskan perbaikan jalan. ",
        poinKunci: [
          { teks: "Ada sumber", sumber: [1] },
          { teks: "Tanpa sumber", sumber: [42] },
        ],
        topik: [{ judul: "Biaya", isi: "Dana 95 juta.", sumber: [2] }],
        peta: {
          konsep: [
            { nama: "Dana desa", definisi: "x" },
            { nama: "dana desa", definisi: "duplikat" },
          ],
          hubungan: [{ dari: "Dana desa", ke: "Tidak ada", label: "x" }],
        },
        tindakLanjut: [],
      },
      valid,
    );
    expect(dropped).toBe(1);
    expect(layers.inti).toBe("Rapat memutuskan perbaikan jalan.");
    expect(layers.peta.konsep).toHaveLength(1);
    expect(layers.peta.hubungan).toEqual([]);
  });
});

describe("skema keluaran AI yang toleran", () => {
  it("memindahkan sumber yang ditulis di dalam teks ke kolom sumber", async () => {
    const { extractionSchema } = await import("./schemas");
    const out = extractionSchema.parse({
      judul: "Jalan",
      poinKunci: ["Jalan rusak 600 meter [4, 5].", { teks: "Terparah dekat jembatan [6]" }],
      konsep: [{ nama: "Dana desa", definisi: "Anggaran desa [13]." }],
      hubungan: [],
      kutipan: [],
      tindakLanjut: [{ jenis: "tugas", teks: "RT mendata warga", sumber: [20] }],
    });
    expect(out.poinKunci).toEqual([
      { teks: "Jalan rusak 600 meter.", sumber: [4, 5] },
      { teks: "Terparah dekat jembatan", sumber: [6] },
    ]);
    expect(out.konsep[0]).toEqual({ nama: "Dana desa", definisi: "Anggaran desa.", sumber: [13] });
    expect(out.tindakLanjut[0].sumber).toEqual([20]);
  });

  it("butir tanpa sumber sama sekali tetap terbaca, lalu dibuang oleh postprocess", async () => {
    const { extractionSchema } = await import("./schemas");
    const out = extractionSchema.parse({
      judul: "x",
      poinKunci: ["Tanpa sumber."],
      konsep: [],
      hubungan: [],
      kutipan: [],
      tindakLanjut: [],
    });
    expect(cleanExtraction(out, new Set([1])).poinKunci).toEqual([]);
  });
});

describe("coverageGaps", () => {
  const part = (partSeq: number, poin: number[], tindak: Array<{ teks: string; sumber: number[] }>) => ({
    partSeq,
    data: {
      judul: `Bagian ${partSeq}`,
      poinKunci: [{ teks: "poin", sumber: poin }],
      konsep: [],
      hubungan: [],
      kutipan: [],
      tindakLanjut: tindak.map((t) => ({ jenis: "tugas" as const, ...t })),
    },
  });
  const summary = (sumber: number[]) => ({
    inti: "x",
    poinKunci: [{ teks: "a", sumber }],
    topik: [],
    peta: { konsep: [], hubungan: [] },
    tindakLanjut: [],
  });

  it("melaporkan tindak lanjut yang tidak dirujuk summary", async () => {
    const { coverageGaps } = await import("./postprocess");
    const gaps = coverageGaps([part(0, [1], [{ teks: "RT mendata warga", sumber: [9] }])], summary([1]));
    expect(gaps.map((g) => g.butir)).toEqual(["RT mendata warga"]);
  });

  it("melaporkan bagian rekaman yang sama sekali tidak terwakili, sekali saja", async () => {
    const { coverageGaps } = await import("./postprocess");
    const gaps = coverageGaps(
      [part(0, [1], []), part(1, [20], [{ teks: "PR minggu depan", sumber: [21] }])],
      summary([1]),
    );
    expect(gaps).toHaveLength(1);
    expect(gaps[0].alasan).toMatch(/Bagian 2/);
  });

  it("tidak melaporkan apa pun bila semuanya terwakili", async () => {
    const { coverageGaps } = await import("./postprocess");
    expect(coverageGaps([part(0, [1], [{ teks: "t", sumber: [2] }])], summary([1, 2]))).toEqual([]);
  });
});

describe("mergeSimilar", () => {
  it("menggabungkan butir hampir sama dan menyatukan sumbernya", async () => {
    const { mergeSimilar } = await import("./postprocess");
    const out = mergeSimilar(
      [
        { jenis: "tugas", teks: "Mr. Buddy mengumpulkan laporan dari peserta pada hari Kamis.", sumber: [10] },
        { jenis: "pertanyaan", teks: "Sesi berikutnya daring atau di kantor kecamatan?", sumber: [12] },
        { jenis: "tugas", teks: "Mr. Buddy mengumpulkan laporan pada hari Kamis.", sumber: [40] },
      ],
      (a, b) => a.jenis === b.jenis,
    );
    expect(out).toHaveLength(2);
    expect(out[0].sumber).toEqual([10, 40]);
  });

  it("tidak menggabungkan butir yang berbeda isinya", async () => {
    const { mergeSimilar } = await import("./postprocess");
    const out = mergeSimilar([
      { teks: "Dana desa tersisa 95 juta rupiah.", sumber: [1] },
      { teks: "Pengecoran penuh butuh 180 juta rupiah.", sumber: [2] },
    ]);
    expect(out).toHaveLength(2);
  });
});
