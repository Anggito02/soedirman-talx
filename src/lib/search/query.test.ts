import { describe, expect, it } from "vitest";
import { HIT_END, HIT_START, MAX_TERMS, searchTerms, splitHighlights, toTsQuery } from "./query";

describe("kueri pencarian", () => {
  it("hanya huruf dan angka, huruf kecil, tanpa duplikat, dengan awalan kata", () => {
    expect(toTsQuery("Anggaran  DESA desa")).toBe("anggaran:* & desa:*");
    expect(toTsQuery("dana-desa 2026")).toBe("dana:* & desa:* & 2026:*");
  });

  it("operator dan tanda baca tidak bisa disisipkan", () => {
    expect(toTsQuery("a & b | !c <-> 'x':* (")).toBeNull();
    expect(toTsQuery("jalan' | !rusak")).toBe("jalan:* & rusak:*");
    expect(toTsQuery("   ")).toBeNull();
    // Kata 1–2 huruf dilewati.
    expect(toTsQuery("di RT 05 jalan")).toBe("jalan:*");
    expect(toTsQuery("di")).toBeNull();
  });

  it("dibatasi jumlah kata", () => {
    expect(searchTerms(Array.from({ length: 20 }, (_, i) => `kata${i}`).join(" "))).toHaveLength(MAX_TERMS);
  });

  it("potongan kalimat dipecah menjadi bagian biasa dan sorotan", () => {
    const snippet = `rapat ${HIT_START}anggaran${HIT_END} dan ${HIT_START}desa${HIT_END}`;
    expect(splitHighlights(snippet)).toEqual([
      { text: "rapat ", hit: false },
      { text: "anggaran", hit: true },
      { text: " dan ", hit: false },
      { text: "desa", hit: true },
    ]);
    expect(splitHighlights("tanpa sorotan")).toEqual([{ text: "tanpa sorotan", hit: false }]);
  });
});
