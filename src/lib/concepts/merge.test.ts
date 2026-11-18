import { describe, expect, it } from "vitest";
import { collectCandidates, conceptKey, decide, embeddingText, mergeRelations, toVectorLiteral } from "./merge";

describe("penggabungan konsep", () => {
  it("memutuskan dari kemiripan: satukan, tanyakan AI, atau konsep baru", () => {
    expect(decide(null)).toBe("new");
    expect(decide(0.95)).toBe("merge");
    expect(decide(0.92)).toBe("merge");
    expect(decide(0.85)).toBe("confirm");
    expect(decide(0.5)).toBe("new");
  });

  it("kunci nama mengabaikan huruf besar, spasi, dan tanda baca di tepi", () => {
    expect(conceptKey("  Dana  Desa. ")).toBe("dana desa");
    expect(conceptKey("“CNN”")).toBe("cnn");
  });

  it("menyatukan konsep bernama sama dari beberapa rekaman dan membuang label pembicara", () => {
    const candidates = collectCandidates([
      { recordingId: "r1", konsep: [{ nama: "Dana desa", definisi: "" }, { nama: "Pembicara 2", definisi: "x" }], hubungan: [] },
      { recordingId: "r2", konsep: [{ nama: "dana Desa", definisi: "Anggaran dari pusat" }, { nama: "Jalan", definisi: "j" }], hubungan: [] },
    ]);
    expect(candidates).toEqual([
      { key: "dana desa", name: "Dana desa", definition: "Anggaran dari pusat", recordingIds: ["r1", "r2"] },
      { key: "jalan", name: "Jalan", definition: "j", recordingIds: ["r2"] },
    ]);
  });

  it("menggabungkan hubungan lewat id konsep dan menghitung dukungan per rekaman", () => {
    const conceptOf = new Map([
      ["jalan", "c1"],
      ["jalan dusun", "c1"],
      ["dana desa", "c2"],
    ]);
    const relations = mergeRelations(
      [
        { recordingId: "r1", konsep: [], hubungan: [{ dari: "Jalan", ke: "Dana desa", label: "dibiayai" }] },
        {
          recordingId: "r2",
          konsep: [],
          hubungan: [
            { dari: "Jalan dusun", ke: "Dana Desa", label: "Dibiayai" },
            { dari: "Jalan", ke: "Jalan dusun", label: "sama" },
            { dari: "Jalan", ke: "Tidak dikenal", label: "x" },
          ],
        },
      ],
      conceptOf,
    );
    expect(relations).toEqual([{ from: "c1", to: "c2", label: "dibiayai", support: 2 }]);
  });

  it("teks embedding memuat definisi bila ada, dan vektor ditulis untuk pgvector", () => {
    expect(embeddingText({ name: "CNN", definition: "Jaringan saraf konvolusi" })).toBe("CNN: Jaringan saraf konvolusi");
    expect(embeddingText({ name: "CNN", definition: "" })).toBe("CNN");
    expect(toVectorLiteral([0.5, -1, 0])).toBe("[0.5,-1,0]");
  });
});
