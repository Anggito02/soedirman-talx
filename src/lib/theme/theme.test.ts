import { describe, expect, it } from "vitest";
import { effectiveTheme, otherTheme, readTheme, themeClass } from "./theme";

describe("tema", () => {
  it("hanya terang dan gelap yang tersimpan; selain itu berarti belum memilih", () => {
    expect(readTheme(undefined)).toBeNull();
    expect(readTheme("perangkat")).toBeNull();
    expect(readTheme("gelap")).toBe("gelap");
    expect(readTheme("terang")).toBe("terang");
  });

  it("kelas <html> sesuai pilihan; belum memilih mengikuti perangkat", () => {
    expect(themeClass("gelap")).toBe("dark");
    expect(themeClass("terang")).toBe("");
    expect(themeClass(null)).toBe("tema-perangkat");
  });

  it("tema yang tampil: pilihan pengguna, atau mode perangkat bila belum memilih", () => {
    expect(effectiveTheme("terang", true)).toBe("terang");
    expect(effectiveTheme(null, true)).toBe("gelap");
    expect(effectiveTheme(null, false)).toBe("terang");
    expect(otherTheme("gelap")).toBe("terang");
  });
});
