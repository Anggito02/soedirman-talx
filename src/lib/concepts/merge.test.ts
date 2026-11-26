import { describe, expect, it } from "vitest";
import { brainMaterial, collectCandidates, conceptKey, decide, decideWithNeighbors, embeddingText, mergeRelations, neighborKeys, sharedNeighbors, toVectorLiteral } from "./merge";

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

describe("sinyal tetangga", () => {
  it("hanya menaikkan pasangan 0,78–0,82 dengan tetangga bersama untuk ditanyakan AI, tidak menyatukan langsung", () => {
    expect(decideWithNeighbors(0.8, 2)).toBe("confirm");
    expect(decideWithNeighbors(0.8, 1)).toBe("new");
    expect(decideWithNeighbors(0.77, 5)).toBe("new");
    expect(decideWithNeighbors(0.85, 5)).toBe("confirm");
    expect(decideWithNeighbors(0.95, 0)).toBe("merge");
    expect(decideWithNeighbors(null, 5)).toBe("new");
  });

  it("tetangga dikumpulkan dua arah dari hubungan semua rekaman; tetangga bersama tidak menghitung kedua konsep itu sendiri", () => {
    const n = neighborKeys([
      { recordingId: "r1", konsep: [], hubungan: [{ dari: "Dana Desa", ke: "Jalan", label: "membiayai" }] },
      { recordingId: "r2", konsep: [], hubungan: [{ dari: "Posyandu", ke: "dana desa", label: "dibiayai" }, { dari: "Anggaran desa", ke: "Jalan", label: "membiayai" }] },
    ]);
    expect([...n.get("dana desa")!].sort()).toEqual(["jalan", "posyandu"]);
    expect([...n.get("jalan")!].sort()).toEqual(["anggaran desa", "dana desa"]);
    expect(sharedNeighbors(n.get("dana desa"), n.get("anggaran desa"))).toBe(1);
    expect(sharedNeighbors(new Set(["a", "b", "x"]), new Set(["a", "b", "y"]), ["a"])).toBe(1);
    expect(sharedNeighbors(undefined, new Set(["a"]))).toBe(0);
  });
});

describe("bahan penyatuan brain dari ekstraksi", () => {
  it("peta ringkas tetap utuh; konsep ekstraksi dibatasi yang paling banyak disebut; hubungan hanya di antara yang terpilih", () => {
    const material = brainMaterial(
      "r1",
      { konsep: [{ nama: "Dana desa", definisi: "" }], hubungan: [] },
      [
        {
          konsep: [
            { nama: "dana desa", definisi: "x", sumber: [1, 2, 3] },
            { nama: "Jalan", definisi: "", sumber: [1, 2] },
            { nama: "Jembatan", definisi: "", sumber: [4] },
            { nama: "Pembicara 1", definisi: "", sumber: [1, 2, 3, 4] },
          ],
          hubungan: [
            { dari: "Jalan", ke: "Dana desa", label: "dibiayai" },
            { dari: "Jembatan", ke: "Dana desa", label: "dibiayai" },
          ],
        },
        { konsep: [{ nama: "Gorong-gorong", definisi: "", sumber: [5, 6] }], hubungan: [] },
      ],
      2,
    );
    expect(material.konsep.map((k) => k.nama)).toEqual(["Dana desa", "Jalan", "Gorong-gorong"]);
    expect(material.hubungan.map((h) => `${h.dari}>${h.ke}`)).toEqual(["Jalan>Dana desa"]);
    expect(brainMaterial("r2", { konsep: [], hubungan: [] }, [], 10)).toEqual({ recordingId: "r2", konsep: [], hubungan: [] });
  });
});
