import { describe, expect, it } from "vitest";
import { connectionCheckSchema, type Extraction } from "@/lib/pipeline/schemas";
import { MAX_EMBEDDING_TEXT, MAX_POINTS, recordingEmbeddingText, recordingPoints } from "./text";

const part = (judul: string, poin: string[], konsep: string[] = []): Extraction => ({
  judul,
  poinKunci: poin.map((teks) => ({ teks, sumber: [] })),
  konsep: konsep.map((nama) => ({ nama, definisi: "", sumber: [] })),
  hubungan: [],
  kutipan: [],
  tindakLanjut: [],
});

describe("bahan saran koneksi", () => {
  it("embedding memakai judul, bagian, poin, dan konsep, lalu dipotong", () => {
    const text = recordingEmbeddingText("Rapat desa", [part("Anggaran", ["Dana naik"], ["APBDes", "Musdes"])]);
    expect(text).toBe("Rapat desa\nAnggaran\nDana naik\nAPBDes, Musdes");
    const long = recordingEmbeddingText("x", [part("y", [`${"a".repeat(3000)}`])]);
    expect(long).toHaveLength(MAX_EMBEDDING_TEXT);
  });

  it("poin untuk pemeriksaan AI diambil merata dari semua bagian", () => {
    const points = recordingPoints([part("A", ["a1", "a2", "a3"]), part("B", ["b1"])]);
    expect(points).toEqual(["a1", "b1", "a2", "a3"]);
    const many = recordingPoints([part("A", Array.from({ length: 30 }, (_, i) => `p${i}`))]);
    expect(many).toHaveLength(MAX_POINTS);
  });

  it('balasan AI "false" berupa teks tetap dibaca tidak terkait', () => {
    const parsed = connectionCheckSchema.parse({ saran: [{ nomor: "1", terkait: "false", topik: "x", alasan: "y" }] });
    expect(parsed.saran[0].terkait).toBe(false);
    expect(connectionCheckSchema.parse({}).saran).toEqual([]);
    const empty = connectionCheckSchema.parse({ saran: [{ nomor: 1, terkait: false, topik: null, alasan: null }] });
    expect(empty.saran[0]).toEqual({ nomor: 1, terkait: false, topik: "", alasan: "" });
    // Butir yang rusak dilewati tanpa membuang butir lain; 1/null dibaca; teks panjang dipotong.
    const mixed = connectionCheckSchema.parse({
      saran: [{ nomor: "x" }, { nomor: 2, terkait: 1, topik: "a".repeat(200), alasan: "b" }, { nomor: 3, terkait: null }],
    });
    expect(mixed.saran.map((s) => [s.nomor, s.terkait, s.topik.length])).toEqual([
      [2, true, 80],
      [3, false, 0],
    ]);
  });
});
