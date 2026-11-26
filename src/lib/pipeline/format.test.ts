import { describe, expect, it } from "vitest";
import { cleanKhusus, isEmptyKhusus, needsKhususUpgrade } from "./format";
import { khususSchema, selfTestSchema, summarySchema, tasksSchema, themesSchema } from "./schemas";

const valid = new Set([1, 2, 3]);

describe("bagian khusus per jenis sesi", () => {
  it("membaca keluaran model yang longgar: null, sumber di dalam teks", () => {
    const tasks = tasksSchema.parse({ tugas: [{ apa: "Siapkan usulan [2]", siapa: null, tenggat: "minggu depan" }] });
    expect(tasks.tugas[0]).toEqual({ apa: "Siapkan usulan", siapa: "", tenggat: "minggu depan", sumber: [2] });
    const themes = themesSchema.parse({ tema: [{ judul: "Jalan", ringkas: null, kutipan: ["Cor dulu [3]"] }] });
    expect(themes.tema[0].kutipan[0]).toEqual({ teks: "Cor dulu", sumber: [3] });
    expect(themes.perbedaan).toEqual([]);
  });

  it("membuang butir tanpa sumber yang sah dan tema tanpa kutipan", () => {
    const interview = cleanKhusus(
      {
        jenis: "interview",
        tema: [
          { judul: "Bersumber", ringkas: "", kutipan: [{ teks: "a", sumber: [1, 99] }] },
          { judul: "Tanpa kutipan sah", ringkas: "", kutipan: [{ teks: "b", sumber: [99] }] },
        ],
        perbedaan: [{ teks: "c", sumber: [] }],
      },
      valid,
    );
    expect(interview).toEqual({
      jenis: "interview",
      versi: 2,
      tema: [{ judul: "Bersumber", ringkas: "", kutipan: [{ teks: "a", sumber: [1] }], kode: [] }],
      perbedaan: [],
    });
  });

  it("menggabungkan tugas yang sama dan menandai hasil kosong", () => {
    const meeting = cleanKhusus(
      {
        jenis: "meeting",
        tugas: [
          { apa: "Siapkan usulan", siapa: "Pak Carik", tenggat: "", sumber: [1] },
          { apa: "siapkan  usulan", siapa: "pak carik", tenggat: "", sumber: [2] },
        ],
      },
      valid,
    );
    expect(meeting.jenis === "meeting" && meeting.tugas).toHaveLength(1);
    const empty = cleanKhusus({ jenis: "learning", ...selfTestSchema.parse({ ujiDiri: [{ pertanyaan: "x?", jawaban: "y", sumber: [9] }] }) }, valid);
    expect(isEmptyKhusus(empty)).toBe(true);
  });

  it("bahan mind map: kode, isu IBIS, dan contoh dirapikan; butir tanpa sumber dibuang; ditandai versi 2", () => {
    const interview = cleanKhusus(
      {
        jenis: "interview",
        tema: [
          {
            judul: "Jalan",
            ringkas: "",
            kutipan: [],
            kode: [
              { label: "Licin", kutipan: [{ teks: "Licin sekali", sumber: [2] }] },
              { label: "Tanpa sumber", kutipan: [{ teks: "x", sumber: [99] }] },
            ],
          },
        ],
        perbedaan: [],
      },
      valid,
    );
    // Kutipan tema kosong diambil dari kodenya; kode tanpa kutipan sah dibuang.
    expect(interview.jenis === "interview" && interview.tema[0]).toEqual({
      judul: "Jalan",
      ringkas: "",
      kutipan: [{ teks: "Licin sekali", sumber: [2] }],
      kode: [{ label: "Licin", kutipan: [{ teks: "Licin sekali", sumber: [2] }] }],
    });

    const meeting = cleanKhusus(
      {
        jenis: "meeting",
        ...tasksSchema.parse({
          tugas: [],
          isu: [
            {
              pertanyaan: "Dicor di mana? [1]",
              usulan: [
                { teks: "Bagian terparah [2]", oleh: null, pro: ["Dana kurang [3]", "Tanpa sumber"], kontra: [] },
                { teks: "Tanpa sumber", oleh: "Bu Sri", pro: [], kontra: [] },
              ],
              keputusan: ["Dicor bulan depan [3]"],
            },
            { pertanyaan: "Isu tanpa sumber", usulan: [], keputusan: [] },
          ],
        }),
      },
      valid,
    );
    expect(meeting.jenis === "meeting" && meeting.versi).toBe(2);
    expect(meeting.jenis === "meeting" && meeting.isu).toEqual([
      {
        pertanyaan: "Dicor di mana?",
        sumber: [1],
        usulan: [{ teks: "Bagian terparah", oleh: "", sumber: [2], pro: [{ teks: "Dana kurang", sumber: [3] }], kontra: [] }],
        keputusan: [{ teks: "Dicor bulan depan", sumber: [3] }],
      },
    ]);

    const learning = cleanKhusus(
      { jenis: "learning", ...selfTestSchema.parse({ ujiDiri: [], contoh: [{ konsep: "Dana", teks: "95 juta [1]" }, { konsep: "X", teks: "y" }] }) },
      valid,
    );
    expect(learning.jenis === "learning" && learning.contoh).toEqual([{ konsep: "Dana", teks: "95 juta", sumber: [1] }]);
  });

  it("bagian khusus lama (tanpa versi) perlu disusun ulang untuk mind map baru", () => {
    expect(needsKhususUpgrade({ jenis: "meeting", tugas: [] })).toBe(true);
    expect(needsKhususUpgrade(cleanKhusus({ jenis: "meeting", tugas: [] }, valid))).toBe(false);
    const old = khususSchema.parse({ jenis: "interview", tema: [], perbedaan: [] });
    expect(old.versi).toBeUndefined();
  });

  it("bagian khusus yang rusak tidak membuat summary gagal dibaca", () => {
    const layers = {
      inti: "Inti.",
      poinKunci: [],
      topik: [],
      peta: { konsep: [], hubungan: [] },
      tindakLanjut: [],
      khusus: { jenis: "rapat-lama", apa: 1 },
    };
    const parsed = summarySchema.safeParse(layers);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.khusus).toBeUndefined();
    expect(khususSchema.safeParse({ jenis: "meeting", tugas: [] }).success).toBe(true);
  });
});

describe("pemeriksaan mutu", () => {
  it("masalah tanpa butir atau alasan tetap dihitung, tidak menolak seluruh pemeriksaan", async () => {
    const { qualitySchema } = await import("./schemas");
    const parsed = qualitySchema.parse({ skorMudahDipahami: 4, masalah: [{ jenis: "tidak_didukung", butir: "x" }, { jenis: "topik_hilang", alasan: null }] });
    expect(parsed.masalah).toEqual([
      { jenis: "tidak_didukung", butir: "x", alasan: "" },
      { jenis: "topik_hilang", butir: "", alasan: "" },
    ]);
  });
});
