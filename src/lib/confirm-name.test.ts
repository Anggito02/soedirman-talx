import { describe, expect, it } from "vitest";
import { sameName } from "./confirm-name";

describe("konfirmasi nama di Zona berbahaya", () => {
  it("mengabaikan huruf besar/kecil dan spasi berlebih", () => {
    expect(sameName("pengarahan komandan  martin ", "Pengarahan Komandan Martin")).toBe(true);
    expect(sameName("RAPAT\tDESA", "Rapat desa")).toBe(true);
  });

  it("menolak nama lain, sebagian nama, dan isian kosong", () => {
    expect(sameName("Pengarahan Komandan", "Pengarahan Komandan Martin")).toBe(false);
    expect(sameName("Rapat desa 2", "Rapat desa")).toBe(false);
    expect(sameName("   ", "")).toBe(false);
    expect(sameName("", "")).toBe(false);
  });
});
