import { describe, expect, it } from "vitest";
import { fromAcceptLanguage, translate } from "./locales";

describe("bahasa", () => {
  it("dipilih dari Accept-Language menurut bobot; selain id/en jatuh ke Indonesia", () => {
    expect(fromAcceptLanguage("en-US,en;q=0.9,id;q=0.8")).toBe("en");
    expect(fromAcceptLanguage("id-ID,id;q=0.9,en;q=0.8")).toBe("id");
    expect(fromAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.5")).toBe("en");
    expect(fromAcceptLanguage("ja,zh;q=0.8")).toBe("id");
    expect(fromAcceptLanguage("id;q=0.2,en;q=0.9")).toBe("en");
    expect(fromAcceptLanguage(null)).toBe("id");
  });

  it("teks tanpa terjemahan tetap tampil dalam bahasa Indonesia, dan nilai diisi", () => {
    expect(translate("en", "Teks yang belum diterjemahkan {n}", { n: 3 })).toBe("Teks yang belum diterjemahkan 3");
    expect(translate("id", "Rekaman {n}", { n: 2 })).toBe("Rekaman 2");
  });
});

describe("bentuk jamak", () => {
  it("memilih bentuk tunggal hanya bila nilainya 1", () => {
    expect(translate("en", "{n} hubungan", { n: 1 })).toBe("1 link");
    expect(translate("en", "{n} hubungan", { n: 4 })).toBe("4 links");
    expect(translate("id", "{n} hubungan", { n: 1 })).toBe("1 hubungan");
  });
});
