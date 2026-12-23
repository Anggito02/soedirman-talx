import { describe, expect, it } from "vitest";
import { isTabOn, pickTab, readTabPrefs, tabPrefsInput } from "./tabs";

describe("pengaturan tab rekaman", () => {
  it("bawaan: tindak lanjut dan uji pemahaman mati, lainnya nyala", () => {
    const prefs = readTabPrefs({});
    expect(prefs["tindak-lanjut"]).toBe(false);
    expect(prefs["uji-pemahaman"]).toBe(false);
    expect(prefs.transkrip).toBe(true);
    expect(prefs.transkrip).toBe(true);
  });

  it("isi rusak memakai bawaan", () => {
    expect(readTabPrefs("rusak")).toEqual(readTabPrefs(null));
    expect(readTabPrefs({ transkrip: "ya" }).transkrip).toBe(true);
  });

  it("kunci tab lama tidak membuang pilihan lain", () => {
    const prefs = readTabPrefs({ "tab-lama": true, transkrip: false, peta: "rusak" });
    expect(prefs.transkrip).toBe(false);
    expect(prefs.peta).toBe(true);
  });

  it("pilihan tersimpan dipakai", () => {
    const prefs = readTabPrefs({ "tindak-lanjut": true, transkrip: false });
    expect(prefs["tindak-lanjut"]).toBe(true);
    expect(prefs.transkrip).toBe(false);
  });

  it("Poin Kunci dan Zona Berbahaya selalu tampil", () => {
    const prefs = readTabPrefs({});
    expect(isTabOn(prefs, "poin-kunci")).toBe(true);
    expect(isTabOn(prefs, "zona-berbahaya")).toBe(true);
    expect(isTabOn(prefs, "tindak-lanjut")).toBe(false);
  });

  it("isian menolak tab yang tidak bisa dimatikan atau tidak dikenal", () => {
    expect(tabPrefsInput.safeParse({ "poin-kunci": false }).success).toBe(false);
    expect(tabPrefsInput.safeParse({ lain: true }).success).toBe(false);
    expect(tabPrefsInput.safeParse({ peta: false }).success).toBe(true);
  });
});

describe("tab yang dibuka", () => {
  const available = ["poin-kunci", "pembicara", "transkrip"] as const;

  it("memakai tab di alamat bila ada", () => {
    expect(pickTab(available, "pembicara", false)).toBe("pembicara");
  });

  it("tab di alamat yang tidak tampil diabaikan", () => {
    expect(pickTab(available, "tindak-lanjut", false)).toBe("poin-kunci");
  });

  it("hasil pencarian membuka transkrip", () => {
    expect(pickTab(available, undefined, true)).toBe("transkrip");
  });

  it("tanpa tab sama sekali", () => {
    expect(pickTab([], undefined, false)).toBeNull();
  });
});
