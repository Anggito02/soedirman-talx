import { describe, expect, it } from "vitest";
import { MAX_DOC_BYTES, MAX_MINDMAP_DEPTH, parseMapDoc, type MindMapEditNode } from "./edit-doc";

const leaf = (id: string, children: MindMapEditNode[] = []): MindMapEditNode => ({ id, text: `Simpul ${id}`, ms: null, origin: "user", children });

describe("dokumen suntingan peta (bagian 35)", () => {
  it("mind map yang sah diterima, termasuk catatan, warna, penanda, dan cap waktu", () => {
    const result = parseMapDoc("mindmap", {
      center: "Rapat",
      form: "rapat",
      branches: [{ ...leaf("a", [leaf("b")]), note: "catatan", color: 3, marks: ["penting"], ms: 61_000, origin: "ai", kind: "isu" }],
    });
    expect(result.ok).toBe(true);
  });

  it("id simpul ganda, pohon terlalu dalam, atau warna di luar palet ditolak", () => {
    expect(parseMapDoc("mindmap", { center: "R", form: "dasar", branches: [leaf("a"), leaf("a")] }).ok).toBe(false);
    let deep = leaf("n0");
    for (let i = 1; i <= MAX_MINDMAP_DEPTH; i++) deep = leaf(`n${i}`, [deep]);
    expect(parseMapDoc("mindmap", { center: "R", form: "dasar", branches: [deep] }).ok).toBe(false);
    expect(parseMapDoc("mindmap", { center: "R", form: "dasar", branches: [{ ...leaf("a"), color: 9 }] }).ok).toBe(false);
  });

  it("peta konsep: konsep harus di awan yang ada, dan hubungan harus menghubungkan dua konsep yang ada", () => {
    const base = {
      clouds: [{ id: "c1", judul: "Dana" }],
      concepts: [
        { key: "k0", nama: "Dana desa", definisi: "", cloud: "c1", origin: "ai" },
        { key: "k1", nama: "Jalan", definisi: "", cloud: "c1", x: 10, y: 20, origin: "user" },
      ],
      relations: [{ from: "k0", to: "k1", label: "membiayai", origin: "user" }],
    };
    expect(parseMapDoc("concept", base).ok).toBe(true);
    expect(parseMapDoc("concept", { ...base, concepts: [{ ...base.concepts[0], cloud: "hilang" }] }).ok).toBe(false);
    expect(parseMapDoc("concept", { ...base, relations: [{ from: "k0", to: "k9", label: "", origin: "user" }] }).ok).toBe(false);
  });

  it("dokumen di atas batas ukuran ditolak sebelum menyentuh database", () => {
    const big = { center: "R", form: "dasar", branches: [{ ...leaf("a"), note: "x".repeat(MAX_DOC_BYTES) }] };
    expect(parseMapDoc("mindmap", big)).toEqual({ ok: false, error: "Peta terlalu besar untuk disimpan." });
  });

  it("ukuran dihitung dalam byte UTF-8, jadi teks beraksara non-Latin tidak lolos lalu ditolak database (bagian 36)", () => {
    // Setengah batas dalam jumlah karakter, tetapi tiga byte per karakter: di atas batas byte.
    const wide = { center: "R", form: "dasar", branches: [{ ...leaf("a"), note: "ꦲ".repeat(MAX_DOC_BYTES / 2) }] };
    expect(parseMapDoc("mindmap", wide)).toEqual({ ok: false, error: "Peta terlalu besar untuk disimpan." });
  });
});
