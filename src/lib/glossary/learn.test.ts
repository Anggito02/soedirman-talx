import { describe, expect, it } from "vitest";
import { learnFromCorrection } from "./learn";

describe("learnFromCorrection", () => {
  it("mempelajari kata yang diganti pada kalimat sama panjang", () => {
    expect(learnFromCorrection("Kita bahas Soedirman Talk hari ini", "Kita bahas Soedirman Talx hari ini")).toEqual([
      { term: "Talx", alias: "Talk" },
    ]);
  });

  it("mengabaikan tanda baca dan perbedaan huruf besar", () => {
    expect(learnFromCorrection("Kata pak hafis, benar.", "Kata pak Hafizh, benar.")).toEqual([{ term: "Hafizh", alias: "hafis" }]);
    expect(learnFromCorrection("halo Dunia", "Halo dunia")).toEqual([]);
  });

  it("tidak mempelajari kalimat yang ditulis ulang atau panjangnya berbeda", () => {
    expect(learnFromCorrection("satu dua tiga", "satu dua tiga empat")).toEqual([]);
    expect(learnFromCorrection("aku makan nasi goreng", "dia minum teh manis")).toEqual([]);
  });

  it("tidak mempelajari angka atau kata sangat pendek", () => {
    expect(learnFromCorrection("harganya 95 juta", "harganya 96 juta")).toEqual([]);
    expect(learnFromCorrection("ke di sana", "ke ia sana")).toEqual([]);
  });
});
