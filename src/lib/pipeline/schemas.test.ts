import { describe, expect, it } from "vitest";
import { conceptMatchSchema, extractionSchema, tasksOutputSchema } from "./schemas";

describe("rujukan nomor dari AI", () => {
  it("nilai rusak dibuang satu per satu, bukan menggagalkan seluruh keluaran", () => {
    expect(conceptMatchSchema.parse({ sama: [1, "2", null, "x", 1.5, 0, -1, "0x10", "1e2", " 4 "] }).sama).toEqual([1, 2, 4]);
    const extraction = extractionSchema.parse({
      judul: "Bagian 1",
      poinKunci: [{ teks: "Dana desa naik", sumber: [0, "3", null, "x"] }],
      konsep: [],
      hubungan: [],
      kutipan: [],
      tindakLanjut: [],
    });
    expect(extraction.poinKunci[0].sumber).toEqual([0, 3]);
  });

  it("rujukan ke butir lain yang rusak tidak cocok dengan butir mana pun", () => {
    const output = tasksOutputSchema.parse({
      tugas: [],
      isu: [{ pertanyaan: "Anggaran?", sumber: [0] }],
      usulan: [
        { isu: 1, teks: "Naikkan", sumber: [0] },
        { isu: null, teks: "Turunkan", sumber: [0] },
      ],
    });
    expect(output.usulan.map((u) => u.isu)).toEqual([1, 0]);
  });
});
