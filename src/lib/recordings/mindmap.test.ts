import { describe, expect, it } from "vitest";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { buildMindMap, sentences } from "./mindmap";

const layers: SummaryLayers = {
  inti: "Rapat jalan dusun.",
  poinKunci: [],
  topik: [
    { judul: "Biaya", isi: "Dana desa tersisa 95 juta. Pengecoran penuh butuh 1.500 meter kubik. Sisanya diajukan.", sumber: [12, 13] },
    { judul: "Jadwal", isi: "Gotong royong tiap Minggu.", sumber: [19] },
  ],
  peta: { konsep: [], hubungan: [] },
  tindakLanjut: [{ jenis: "tugas", teks: "Pak Carik menyiapkan usulan.", sumber: [17] }],
};

describe("mind map", () => {
  it("tidak memotong kalimat setelah singkatan", () => {
    expect(sentences("Dr. Budi dan Pak. Carik hadir. Prof. Ani menjelaskan.")).toEqual(["Dr. Budi dan Pak. Carik hadir.", "Prof. Ani menjelaskan."]);
  });

  it("memecah penjelasan topik menjadi kalimat tanpa memotong angka", () => {
    expect(sentences("Dana 95 juta. Butuh 1.500 meter. Sisanya diajukan.")).toEqual([
      "Dana 95 juta.",
      "Butuh 1.500 meter.",
      "Sisanya diajukan.",
    ]);
  });

  it("pusat = judul, cabang = topik lalu tindak lanjut, dengan cap waktu", () => {
    const times = new Map([[12, 1000], [13, 2000], [17, 5000], [19, 9000]]);
    const timeOf = (sumber: number[]) => {
      const found = sumber.map((s) => times.get(s)).filter((t): t is number => t !== undefined);
      return found.length ? Math.min(...found) : null;
    };
    const map = buildMindMap(layers, "Rapat Dusun", timeOf, "Tindak lanjut");
    expect(map.center).toBe("Rapat Dusun");
    expect(map.branches.map((b) => [b.kind, b.title, b.ms, b.leaves.length])).toEqual([
      ["topik", "Biaya", 1000, 3],
      ["topik", "Jadwal", 9000, 1],
      ["tindak-lanjut", "Tindak lanjut", null, 1],
    ]);
    expect(map.branches[2].leaves[0]).toEqual({ text: "Pak Carik menyiapkan usulan.", ms: 5000 });
  });

  it("tanpa tindak lanjut tidak ada cabang tindak lanjut", () => {
    const map = buildMindMap({ ...layers, tindakLanjut: [] }, "x", () => null, "Tindak lanjut");
    expect(map.branches.every((b) => b.kind === "topik")).toBe(true);
  });
});
