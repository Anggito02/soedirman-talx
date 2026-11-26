import { describe, expect, it } from "vitest";
import { scoreNovak } from "./novak";

const k = (nama: string) => ({ nama, definisi: "" });
const h = (dari: string, ke: string, label = "terkait") => ({ dari, ke, label });

describe("skor struktur Novak", () => {
  it("menghitung proposisi, tingkat, cabang, dan garis silang dari konsep pusat", () => {
    // Pusat A; B dan C anak A; D anak B; garis silang C–D.
    const score = scoreNovak({
      konsep: [k("A"), k("B"), k("C"), k("D")],
      hubungan: [h("A", "B"), h("A", "C"), h("B", "D"), h("C", "D")],
    });
    expect(score).toMatchObject({ konsep: 4, proposisi: 4, tingkat: 2, garisSilang: 1, ditemukan: null });
    expect(score.cabang).toBeGreaterThanOrEqual(1);
    expect(score.skor).toBe(score.proposisi + score.tingkat * 5 + score.cabang + score.garisSilang * 10);
  });

  it("hubungan ganda, ke konsep yang tidak ada, atau ke diri sendiri tidak dihitung", () => {
    const score = scoreNovak({
      konsep: [k("A"), k("B"), k("a")],
      hubungan: [h("A", "B"), h("a", "b"), h("A", "A"), h("A", "Z"), h("A", "B", "")],
    });
    expect(score).toMatchObject({ konsep: 2, proposisi: 1, tingkat: 1, cabang: 0, garisSilang: 0 });
  });

  it("persentase konsep yang disebut di transkrip", () => {
    const transcript = new Map([
      [1, "Dana desa tinggal 95 juta."],
      [2, "Jalan dusun dicor dulu."],
    ]);
    const score = scoreNovak({ konsep: [k("Dana desa"), k("Jalan dusun"), k("Infrastruktur"), k("Keuangan")], hubungan: [] }, transcript);
    expect(score.ditemukan).toBe(50);
  });

  it("peta kosong bernilai nol", () => {
    expect(scoreNovak({ konsep: [], hubungan: [] }, new Map())).toEqual({ konsep: 0, proposisi: 0, tingkat: 0, cabang: 0, garisSilang: 0, skor: 0, ditemukan: null });
  });
});
