import { describe, expect, it } from "vitest";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { buildMindMap, sentences, type MindMapNode } from "./mindmap";
import type { RecordingMap } from "./recording-map";

const labels = { followUp: "Tindak lanjut", differences: "Perbedaan pendapat" };
/** Pohon sebagai teks bertingkat, supaya bentuknya mudah dibandingkan. */
const outline = (nodes: MindMapNode[], depth = 0): string[] =>
  nodes.flatMap((n) => [`${"  ".repeat(depth)}${n.kind}: ${n.text}${n.by ? ` (${n.by})` : ""}`, ...outline(n.children, depth + 1)]);

const layers: SummaryLayers = {
  inti: "Rapat jalan dusun.",
  poinKunci: [],
  topik: [
    { judul: "Biaya", isi: "Dana desa tersisa 95 juta. Pengecoran penuh butuh 1.500 meter kubik. Sisanya diajukan.", sumber: [12, 13] },
    { judul: "Jadwal", isi: "Gotong royong tiap Minggu.", sumber: [19] },
  ],
  peta: { konsep: [], hubungan: [] },
  tindakLanjut: [{ jenis: "tugas", teks: "Pak Carik menyiapkan usulan.", sumber: [17] }],
};

describe("mind map", () => {
  it("tidak memotong kalimat setelah singkatan", () => {
    expect(sentences("Dr. Budi dan Pak. Carik hadir. Prof. Ani menjelaskan.")).toEqual(["Dr. Budi dan Pak. Carik hadir.", "Prof. Ani menjelaskan."]);
  });

  it("memecah penjelasan topik menjadi kalimat tanpa memotong angka", () => {
    expect(sentences("Dana 95 juta. Butuh 1.500 meter. Sisanya diajukan.")).toEqual([
      "Dana 95 juta.",
      "Butuh 1.500 meter.",
      "Sisanya diajukan.",
    ]);
  });

  it("pusat = judul, cabang = topik lalu tindak lanjut, dengan cap waktu", () => {
    const times = new Map([[12, 1000], [13, 2000], [17, 5000], [19, 9000]]);
    const timeOf = (sumber: number[]) => {
      const found = sumber.map((s) => times.get(s)).filter((t): t is number => t !== undefined);
      return found.length ? Math.min(...found) : null;
    };
    const map = buildMindMap(layers, "Rapat Dusun", timeOf, labels);
    expect(map.center).toBe("Rapat Dusun");
    expect(map.form).toBe("dasar");
    expect(map.branches.map((b) => [b.kind, b.text, b.ms, b.children.length])).toEqual([
      ["topik", "Biaya", 1000, 3],
      ["topik", "Jadwal", 9000, 1],
      ["tindak-lanjut", "Tindak lanjut", null, 1],
    ]);
    expect(map.branches[2].children[0]).toEqual({ kind: "teks", text: "Pak Carik menyiapkan usulan.", ms: 5000, children: [] });
  });

  it("tanpa tindak lanjut tidak ada cabang tindak lanjut", () => {
    const map = buildMindMap({ ...layers, tindakLanjut: [] }, "x", () => null, labels);
    expect(map.branches.every((b) => b.kind === "topik")).toBe(true);
  });
});

describe("mind map per jenis sesi", () => {
  it("rapat (IBIS): isu → usulan dan pengusulnya → pro dan kontra; keputusan di bawah isu", () => {
    const map = buildMindMap(
      {
        ...layers,
        khusus: {
          jenis: "meeting",
          versi: 2,
          tugas: [],
          isu: [
            {
              pertanyaan: "Bagian mana yang dicor dulu?",
              sumber: [12],
              usulan: [
                {
                  teks: "Cor 150 meter terparah.",
                  oleh: "Pak Kades",
                  sumber: [13],
                  pro: [{ teks: "Dana belum cukup.", sumber: [12] }],
                  kontra: [{ teks: "Bagian lain makin rusak.", sumber: [13] }],
                },
              ],
              keputusan: [{ teks: "Dicor bulan depan.", sumber: [19] }],
            },
          ],
        },
      },
      "Rapat",
      () => null,
      labels,
    );
    expect(map.form).toBe("rapat");
    expect(outline(map.branches)).toEqual([
      "isu: Bagian mana yang dicor dulu?",
      "  usulan: Cor 150 meter terparah. (Pak Kades)",
      "    pro: Dana belum cukup.",
      "    kontra: Bagian lain makin rusak.",
      "  keputusan: Dicor bulan depan.",
      "tindak-lanjut: Tindak lanjut",
      "  teks: Pak Carik menyiapkan usulan.",
    ]);
  });

  it("rapat tanpa isu (bagian khusus lama) tetap memakai bentuk dasar", () => {
    const map = buildMindMap({ ...layers, khusus: { jenis: "meeting", tugas: [] } }, "Rapat", () => null, labels);
    expect(map.form).toBe("dasar");
  });

  it("interview: tema → kode → kutipan, lalu perbedaan pendapat", () => {
    const map = buildMindMap(
      {
        ...layers,
        tindakLanjut: [],
        khusus: {
          jenis: "interview",
          versi: 2,
          tema: [
            {
              judul: "Akses jalan",
              ringkas: "",
              kutipan: [{ teks: "Jalannya licin.", sumber: [12] }],
              kode: [{ label: "Musim hujan", kutipan: [{ teks: "Jalannya licin.", sumber: [12] }] }],
            },
          ],
          perbedaan: [{ teks: "Satu warga ingin dicor penuh.", sumber: [13] }],
        },
      },
      "Wawancara",
      () => null,
      labels,
    );
    expect(map.form).toBe("interview");
    expect(outline(map.branches)).toEqual([
      "tema: Akses jalan",
      "  kode: Musim hujan",
      "    kutipan: Jalannya licin.",
      "perbedaan: Perbedaan pendapat",
      "  teks: Satu warga ingin dicor penuh.",
    ]);
  });

  it("pembelajaran: topik → konsep dari awan peta → contoh; contoh tanpa konsep tampil ke topik terdekat", () => {
    const concepts: RecordingMap = {
      clouds: [{ id: "t0", judul: "Biaya", sumber: [12, 13] }],
      concepts: [
        { key: "k0", nama: "Dana desa", definisi: "Uang desa.", cloud: "t0", sumber: [12], rank: 0.7 },
        { key: "k1", nama: "Swadaya", definisi: "", cloud: "t0", sumber: [13], rank: 0.3 },
      ],
      relations: [],
      center: "k0",
    };
    const map = buildMindMap(
      {
        ...layers,
        tindakLanjut: [],
        khusus: {
          jenis: "learning",
          versi: 2,
          ujiDiri: [],
          contoh: [
            { konsep: "dana Desa", teks: "Sisa 95 juta dipakai untuk 150 meter.", sumber: [12] },
            { konsep: "Gotong royong", teks: "Warga kerja bakti tiap Minggu.", sumber: [19] },
          ],
        },
      },
      "Kelas",
      () => null,
      labels,
      concepts,
    );
    expect(map.form).toBe("pembelajaran");
    expect(outline(map.branches)).toEqual([
      "topik: Biaya",
      "  konsep: Dana desa: Uang desa.",
      "    contoh: Sisa 95 juta dipakai untuk 150 meter.",
      "  konsep: Swadaya",
      "topik: Jadwal",
      "  teks: Gotong royong tiap Minggu.",
      "  contoh: Gotong royong: Warga kerja bakti tiap Minggu.",
    ]);
  });
});
