import { describe, expect, it } from "vitest";
import { EN } from "./en";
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
    expect(translate(EN, "Teks yang belum diterjemahkan {n}", { n: 3 })).toBe("Teks yang belum diterjemahkan 3");
    expect(translate(null, "Rekaman {n}", { n: 2 })).toBe("Rekaman 2");
  });
});

describe("bentuk jamak", () => {
  it("memilih bentuk tunggal hanya bila nilainya 1", () => {
    expect(translate(EN, "{n} hubungan", { n: 1 })).toBe("1 link");
    expect(translate(EN, "{n} hubungan", { n: 4 })).toBe("4 links");
    expect(translate(null, "{n} hubungan", { n: 1 })).toBe("1 hubungan");
  });
});

describe("teks progres pemrosesan", () => {
  it("menerjemahkan teks tetap dan teks berangka", async () => {
    const { progressText } = await import("@/lib/recordings/progress");
    const { translator } = await import("./locales");
    const en = translator("en", EN);
    expect(progressText("Menyusun ringkasan", en)).toBe("Summarizing");
    expect(progressText("Mentranskripsi bagian 2 dari 5", en)).toBe("Transcribing part 2 of 5");
    expect(progressText("Merangkum Pembicara 3", en)).toBe("Summarizing Speaker 3");
    expect(progressText("Mentranskripsi bagian 2 dari 5", translator("id", null))).toBe("Mentranskripsi bagian 2 dari 5");
  });
});
