import { describe, expect, it } from "vitest";
import { cleanBrainSummary } from "./postprocess";
import { BRAIN_SUMMARY_EXAMPLE, brainSummarySchema } from "./schemas";

describe("summary brain", () => {
  it("menerima contoh di instruksi dan butir teks polos tanpa rujukan", () => {
    expect(brainSummarySchema.safeParse(BRAIN_SUMMARY_EXAMPLE).success).toBe(true);
    const parsed = brainSummarySchema.parse({ ...BRAIN_SUMMARY_EXAMPLE, poinKunci: ["Dana desa 95 juta."] });
    expect(parsed.poinKunci).toEqual([{ teks: "Dana desa 95 juta.", rekaman: [] }]);
  });

  it("menerima rujukan yang ditulis sebagai angka teks atau di kolom sumber", () => {
    const parsed = brainSummarySchema.parse({
      ...BRAIN_SUMMARY_EXAMPLE,
      poinKunci: [{ teks: "A", rekaman: ["1", "2"] }, { teks: "B", sumber: [3] }],
    });
    expect(parsed.poinKunci.map((p) => p.rekaman)).toEqual([[1, 2], [3]]);
  });

  it("menerima konsep berupa teks polos dan membuang hubungan yang bukan objek", () => {
    const parsed = brainSummarySchema.parse({
      ...BRAIN_SUMMARY_EXAMPLE,
      peta: { konsep: ["Jalan", { nama: "Dana", definisi: "uang" }], hubungan: ["Jalan -> Dana", { dari: "Jalan", ke: "Dana", label: "dibiayai" }] },
    });
    expect(parsed.peta.konsep).toEqual([{ nama: "Jalan", definisi: "" }, { nama: "Dana", definisi: "uang" }]);
    expect(parsed.peta.hubungan).toEqual([{ dari: "Jalan", ke: "Dana", label: "dibiayai" }]);
  });

  it("membuang rujukan di luar daftar dan butir yang tidak bisa ditelusuri", () => {
    const parsed = brainSummarySchema.parse({
      ...BRAIN_SUMMARY_EXAMPLE,
      poinKunci: [
        { teks: "Ada sumbernya.", rekaman: [2, 9, 2, 0] },
        { teks: "Sumbernya tidak ada.", rekaman: [9] },
        { teks: "Tanpa sumber.", rekaman: [] },
      ],
    });
    const cleaned = cleanBrainSummary(parsed, 3);
    expect(cleaned.poinKunci).toEqual([{ teks: "Ada sumbernya.", rekaman: [2] }]);
  });

  it("membatasi jumlah butir dan merapikan peta", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ teks: `Poin ${i}`, rekaman: [1] }));
    const parsed = brainSummarySchema.parse({
      ...BRAIN_SUMMARY_EXAMPLE,
      poinKunci: many,
      peta: {
        konsep: [
          { nama: "Jalan", definisi: "a" },
          { nama: "jalan ", definisi: "dobel" },
          { nama: "Dana", definisi: "b" },
          { nama: "Pembicara 2", definisi: "label" },
        ],
        hubungan: [
          { dari: "Jalan", ke: "Dana", label: "dibiayai" },
          { dari: "Jalan", ke: "Tidak ada", label: "x" },
          { dari: "Jalan", ke: "Jalan", label: "diri sendiri" },
          { dari: "Pembicara 2", ke: "Jalan", label: "bertanya" },
        ],
      },
    });
    const cleaned = cleanBrainSummary(parsed, 1);
    expect(cleaned.poinKunci).toHaveLength(10);
    expect(cleaned.peta.konsep.map((k) => k.nama)).toEqual(["Jalan", "Dana"]);
    expect(cleaned.peta.hubungan).toEqual([{ dari: "Jalan", ke: "Dana", label: "dibiayai" }]);
  });
});
