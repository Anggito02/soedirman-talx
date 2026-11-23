import { describe, expect, it } from "vitest";
import { nextTheme, readTheme, themeClass } from "./theme";

describe("tema", () => {
  it("nilai cookie yang tidak dikenal kembali ke ikuti perangkat", () => {
    expect(readTheme(undefined)).toBe("perangkat");
    expect(readTheme("ungu")).toBe("perangkat");
    expect(readTheme("gelap")).toBe("gelap");
  });

  it("kelas <html> sesuai pilihan", () => {
    expect(themeClass("gelap")).toBe("dark");
    expect(themeClass("terang")).toBe("");
    expect(themeClass("perangkat")).toBe("tema-perangkat");
  });

  it("tombol cepat berputar perangkat, terang, gelap", () => {
    expect([nextTheme("perangkat"), nextTheme("terang"), nextTheme("gelap")]).toEqual(["terang", "gelap", "perangkat"]);
  });
});
