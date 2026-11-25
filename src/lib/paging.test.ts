import { describe, expect, it } from "vitest";
import { hrefWith, likePattern, MAX_QUERY_LENGTH, offsetOf, pageCount, pageParam, queryParam } from "./paging";

describe("nomor halaman dan pencarian judul", () => {
  it("nomor halaman yang tidak sah menjadi halaman 1", () => {
    expect(pageParam("3")).toBe(3);
    for (const bad of [undefined, "", "0", "-2", "1.5", "abc", "99999", ["2", "3"]]) expect(pageParam(bad)).toBe(1);
  });

  it("kata pencarian dirapikan, dipotong, dan kosong menjadi null", () => {
    expect(queryParam("  rapat   desa ")).toBe("rapat desa");
    expect(queryParam("   ")).toBeNull();
    expect(queryParam(undefined)).toBeNull();
    expect(queryParam(["a", "b"])).toBeNull();
    expect(queryParam("x".repeat(500))).toHaveLength(MAX_QUERY_LENGTH);
  });

  it("karakter khusus ilike dibaca apa adanya", () => {
    expect(likePattern("rapat")).toBe("%rapat%");
    expect(likePattern("100%_a\\b")).toBe("%100\\%\\_a\\\\b%");
  });

  it("alamat mempertahankan parameter lain dan membuang halaman 1", () => {
    expect(hrefWith("/beranda", { q: "rapat", halaman_brain: "2" }, { halaman: 3 })).toBe("/beranda?q=rapat&halaman_brain=2&halaman=3");
    expect(hrefWith("/beranda", { q: "rapat", halaman: "3" }, { halaman: 1 })).toBe("/beranda?q=rapat");
    expect(hrefWith("/beranda", { halaman: "2" }, { q: null, halaman: null })).toBe("/beranda");
  });

  it("jumlah halaman dan offset", () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(20, 20)).toBe(1);
    expect(pageCount(21, 20)).toBe(2);
    expect(offsetOf(3, 20)).toBe(40);
  });
});
