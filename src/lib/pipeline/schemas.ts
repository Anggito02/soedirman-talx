import { z } from "zod";

/**
 * Bentuk keluaran AI pada alur pemrosesan (docs/PLAN.md bagian 8 dan 9).
 *
 * Skema sengaja longgar soal jumlah butir: model kadang memberi lebih atau kurang dari yang diminta,
 * dan itu dirapikan oleh `./postprocess.ts`, bukan dijadikan galat. Yang tidak ditawar: bentuk dan
 * rujukan sumber. `sumber` berisi nomor segmen transkrip yang mendukung butir itu.
 *
 * Model kadang menulis sumber di dalam teks ("Jalan rusak [4, 5].") atau memberi butir sebagai teks
 * polos. `cited` merapikan kedua bentuk itu sebelum divalidasi (terlihat pada uji 14 Nov 2026).
 */

const CITATION = /\s*\[(\d+(?:\s*[,;]\s*\d+)*)\]/g;

/** Nomor sumber yang ditulis di dalam teks, mis. "[4, 5]". */
export function citationsIn(text: string): number[] {
  return [...text.matchAll(CITATION)].flatMap((m) => m[1].split(/[,;]/).map((n) => Number(n.trim())));
}

export function stripCitations(text: string): string {
  return text.replace(CITATION, "").replace(/\s+([.,;:])/g, "$1").trim();
}

/**
 * Daftar nomor rujukan dari AI. Angka dan angka dalam teks ("3") diterima; nilai rusak (`null`, teks lain, pecahan,
 * di bawah `min`) dibuang satu per satu, bukan menggagalkan seluruh keluaran (temuan LOW release-gate bagian 33).
 */
function numberList(min: number) {
  return z.array(z.unknown()).transform((values) =>
    values.flatMap((value) => {
      // Teks hanya diterima bila berisi angka desimal biasa ("3"), bukan "0x10" atau "1e2" (temuan LOW bagian 38).
      const n = typeof value === "number" ? value : typeof value === "string" && /^\s*\d+\s*$/.test(value) ? Number(value) : NaN;
      return Number.isInteger(n) && n >= min ? [n] : [];
    }),
  );
}

const sumber = numberList(0);
const teks = z.string().trim().min(1);

/**
 * Butir bersumber. Menerima objek lengkap, objek tanpa `sumber` (sumber diambil dari teksnya), atau
 * teks polos (dijadikan `{ teks, sumber }`). Penanda sumber selalu dibuang dari teks yang ditampilkan.
 */
function cited<S extends z.ZodRawShape>(shape: S, textKeys: Array<keyof S & string>) {
  return z.preprocess(
    (value) => {
      if (typeof value === "string") return { [textKeys[0]]: stripCitations(value), sumber: citationsIn(value) };
      if (!value || typeof value !== "object") return value;
      const record = { ...(value as Record<string, unknown>) };
      const found: number[] = [];
      for (const key of textKeys) {
        if (typeof record[key] === "string") {
          found.push(...citationsIn(record[key]));
          record[key] = stripCitations(record[key]);
        }
      }
      if (!Array.isArray(record.sumber)) record.sumber = found;
      return record;
    },
    z.object({ ...shape, sumber }),
  );
}

export const followUpKind = z.enum(["keputusan", "tugas", "pertanyaan"]);

/** Tahap 4: ekstraksi satu bagian rekaman. */
export const extractionSchema = z.object({
  judul: teks,
  poinKunci: z.array(cited({ teks }, ["teks"])),
  konsep: z.array(cited({ nama: teks, definisi: teks }, ["definisi", "nama"])),
  hubungan: z.array(cited({ dari: teks, ke: teks, label: teks }, ["label"])),
  kutipan: z.array(cited({ teks }, ["teks"])),
  tindakLanjut: z.array(cited({ jenis: followUpKind, teks }, ["teks"])),
});
export type Extraction = z.infer<typeof extractionSchema>;

/** Teks pendamping yang boleh kosong; model kadang memberi `null`. */
const optionalText = z
  .string()
  .nullish()
  .transform((value) => stripCitations(value ?? ""));

/**
 * Tahap 6b: bagian khusus per jenis sesi (docs/PLAN.md bagian 23). Satu skema per jenis untuk keluaran AI;
 * yang disimpan di `layers.khusus` adalah gabungan bertanda `jenis`.
 */
/**
 * Bahan mind map per jenis sesi (docs/PLAN.md bagian 33, potongan 3) ikut disusun di panggilan yang sama. Kolomnya
 * opsional: bagian khusus lama tidak memilikinya, dan `versi` (2) menandai bagian khusus yang sudah memuatnya.
 */
const citedText = cited({ teks }, ["teks"]);
export const KHUSUS_VERSION = 2;

export const selfTestSchema = z.object({
  ujiDiri: z.array(cited({ pertanyaan: teks, jawaban: teks }, ["jawaban", "pertanyaan"])).default([]),
  /** Contoh konkret per konsep dari sesi, untuk mind map topik → konsep → contoh. */
  contoh: z.array(cited({ konsep: teks, teks }, ["teks"])).optional(),
});
export const themesSchema = z.object({
  tema: z
    .array(
      z.object({
        judul: teks.transform(stripCitations),
        ringkas: optionalText,
        kutipan: z.array(citedText).default([]),
        /** Kode (pola berulang) di dalam tema, masing-masing dengan kutipannya, untuk mind map tema → kode → kutipan. */
        kode: z.array(z.object({ label: teks.transform(stripCitations), kutipan: z.array(citedText).default([]) })).optional(),
      }),
    )
    .default([]),
  perbedaan: z.array(citedText).default([]),
});
export const tasksSchema = z.object({
  tugas: z.array(cited({ apa: teks, siapa: optionalText, tenggat: optionalText }, ["apa"])).default([]),
  /** Peta isu rapat gaya IBIS: isu → usulan (dan pengusulnya) → alasan pro dan kontra → keputusan. */
  isu: z
    .array(
      cited(
        {
          pertanyaan: teks,
          usulan: z.array(cited({ teks, oleh: optionalText, pro: z.array(citedText).default([]), kontra: z.array(citedText).default([]) }, ["teks"])).default([]),
          keputusan: z.array(citedText).default([]),
        },
        ["pertanyaan"],
      ),
    )
    .optional(),
});

/**
 * Bentuk keluaran AI untuk bahan mind map: daftar datar yang saling merujuk lewat nomor (mulai 1), bukan pohon.
 * Uji 26 Nov 2026: gemma menulis JSON rusak untuk struktur IBIS bersarang empat tingkat, sedangkan skema dua tingkat
 * selama ini lancar. `format.ts` menyusunnya kembali menjadi pohon `isu` dan `kode` sebelum disimpan.
 */
/** Rujukan ke butir lain (mulai 1). Rujukan rusak menjadi 0, yang tidak cocok dengan butir mana pun, jadi butirnya dilewati. */
const ref = z.coerce.number().int().min(1).catch(0);
export const tasksOutputSchema = z.object({
  tugas: tasksSchema.shape.tugas,
  isu: z.array(cited({ pertanyaan: teks }, ["pertanyaan"])).default([]),
  usulan: z.array(cited({ isu: ref, teks, oleh: optionalText }, ["teks"])).default([]),
  alasan: z.array(cited({ usulan: ref, jenis: z.enum(["pro", "kontra"]), teks }, ["teks"])).default([]),
  keputusan: z.array(cited({ isu: ref, teks }, ["teks"])).default([]),
});
export const themesOutputSchema = z.object({
  tema: z
    .array(z.object({ judul: teks.transform(stripCitations), ringkas: optionalText, kutipan: z.array(citedText).default([]) }))
    .default([]),
  kode: z.array(z.object({ tema: ref, label: teks.transform(stripCitations), kutipan: z.array(citedText).default([]) })).default([]),
  perbedaan: themesSchema.shape.perbedaan,
});

const version = z.number().int().optional();
export const khususSchema = z.discriminatedUnion("jenis", [
  selfTestSchema.extend({ jenis: z.literal("learning"), versi: version }),
  themesSchema.extend({ jenis: z.literal("interview"), versi: version }),
  tasksSchema.extend({ jenis: z.literal("meeting"), versi: version }),
]);
export type Khusus = z.infer<typeof khususSchema>;

/** Tahap 6: summary lima lapis (docs/PLAN.md bagian 9). */
export const summarySchema = z.object({
  inti: z.string().trim().min(1).transform(stripCitations),
  poinKunci: z.array(cited({ teks }, ["teks"])),
  topik: z.array(cited({ judul: teks, isi: teks }, ["isi", "judul"])),
  peta: z.object({
    konsep: z.array(z.object({ nama: teks, definisi: teks.transform(stripCitations) })),
    hubungan: z.array(z.object({ dari: teks, ke: teks, label: teks })),
  }),
  tindakLanjut: z.array(cited({ jenis: followUpKind, teks }, ["teks"])),
  /**
   * Bagian khusus per jenis sesi, ditambahkan sesudah summary (tahap 6b). Tidak diminta dari model summary.
   * Bila rusak, diabaikan saja supaya summary tetap tampil.
   */
  khusus: khususSchema.optional().catch(undefined),
});
export type SummaryLayers = z.infer<typeof summarySchema>;

/** Tahap 7: pemeriksaan mutu terhadap rubrik. */
export const qualitySchema = z.object({
  skorMudahDipahami: z.coerce.number().int().min(1).max(5),
  masalah: z.array(
    z.object({
      jenis: z.enum(["tidak_didukung", "topik_hilang", "sulit_dipahami"]),
      // Model kadang lupa mengisi salah satu kolom (set uji 24 Nov 2026). Masalahnya tetap dihitung; tanpa ini seluruh
      // pemeriksaan ditolak dan langkah summary diulang dari awal.
      butir: z.string().nullish().transform((v) => v ?? ""),
      alasan: z.string().nullish().transform((v) => v ?? ""),
    }),
  ),
});
export type QualityReport = z.infer<typeof qualitySchema>;

/** Contoh bentuk yang disertakan di instruksi; model lebih patuh pada contoh daripada pada skema. */
export const EXTRACTION_EXAMPLE = {
  judul: "Biaya perbaikan jalan",
  poinKunci: [{ teks: "Dana desa yang tersisa 95 juta rupiah.", sumber: [13] }],
  konsep: [{ nama: "Dana desa", definisi: "Anggaran desa untuk pembangunan.", sumber: [13] }],
  hubungan: [{ dari: "Jalan dusun", ke: "Dana desa", label: "dibiayai", sumber: [15] }],
  kutipan: [{ teks: "Yang 150 meter paling parah kita cor dulu.", sumber: [15] }],
  tindakLanjut: [{ jenis: "tugas", teks: "Pak Carik menyiapkan usulan ke kabupaten.", sumber: [17] }],
};

export const SUMMARY_EXAMPLE = {
  inti: "Rapat membahas perbaikan jalan dusun. Warga sepakat memperbaiki bagian terparah lebih dulu.",
  poinKunci: [{ teks: "Bagian terparah 150 meter dicor dengan dana desa.", sumber: [15] }],
  topik: [{ judul: "Biaya", isi: "Dana desa tersisa 95 juta. Pengecoran penuh butuh 180 juta.", sumber: [12, 13] }],
  peta: {
    konsep: [
      { nama: "Jalan dusun", definisi: "Jalan dari pertigaan masjid sampai jembatan." },
      { nama: "Dana desa", definisi: "Anggaran desa untuk pembangunan." },
    ],
    hubungan: [{ dari: "Jalan dusun", ke: "Dana desa", label: "dibiayai" }],
  },
  tindakLanjut: [{ jenis: "keputusan", teks: "Gotong royong tiap Minggu mulai tanggal 9.", sumber: [19] }],
};

export const QUALITY_EXAMPLE = {
  skorMudahDipahami: 4,
  masalah: [{ jenis: "tidak_didukung", butir: "Gotong royong mulai 9 April", alasan: "Bahan sumber tidak menyebut bulan." }],
};

/** Ringkasan per pembicara (docs/PLAN.md bagian 19). */
export const speakerSummarySchema = z.object({
  /** Usulan nama dari perkenalan diri di transkrip (docs/PLAN.md bagian 43); nama dari pengguna tetap diutamakan. */
  nama: z
    .string()
    .nullish()
    .transform((v) => {
      const name = (v ?? "").trim();
      return name && name.length <= 60 && !/^(null|tidak ada|-)$/i.test(name) ? name : null;
    }),
  pokok: z.array(cited({ teks }, ["teks"])),
  kekhawatiran: z.array(cited({ teks }, ["teks"])),
  usulan: z.array(cited({ teks }, ["teks"])),
  pertanyaan: z.array(cited({ teks }, ["teks"])),
});
export type SpeakerSummary = z.infer<typeof speakerSummarySchema>;

export const SPEAKER_SUMMARY_EXAMPLE = {
  nama: "Pak Wiryo",
  pokok: [{ teks: "Ia melaporkan jalan dekat jembatan bisa ambrol sebelum panen.", sumber: [1] }],
  kekhawatiran: [{ teks: "Ia khawatir dana desa yang tersisa, 95 juta rupiah, tidak cukup.", sumber: [4] }],
  usulan: [{ teks: "Ia mengusulkan memperbaiki dulu 150 meter yang paling parah.", sumber: [7] }],
  pertanyaan: [{ teks: "Ia menanyakan siapa yang menyiapkan usulan ke kabupaten.", sumber: [9] }],
};

/** Naskah rekap suara: paragraf yang dibacakan berurutan (docs/PLAN.md bagian 20). */
export const recapScriptSchema = z.object({
  paragraf: z.array(z.string().trim().min(1)).min(1),
});
export type RecapScript = z.infer<typeof recapScriptSchema>;

/**
 * Summary tingkat brain: gabungan summary banyak rekaman (docs/PLAN.md bagian 14, Fase 2).
 * `rekaman` berisi nomor rekaman (mulai 1) seperti di daftar bahan, bukan nomor segmen transkrip.
 */
const rekaman = numberList(1);

/** Butir yang boleh ditulis sebagai teks polos; rujukannya diambil dari `rekaman` atau `sumber`. */
function fromRecordings<S extends z.ZodRawShape>(shape: S, textKey: keyof S & string) {
  return z.preprocess(
    (value) => {
      if (typeof value === "string") return { [textKey]: value, rekaman: [] };
      if (!value || typeof value !== "object") return value;
      const record = { ...(value as Record<string, unknown>) };
      if (!Array.isArray(record.rekaman)) record.rekaman = Array.isArray(record.sumber) ? record.sumber : [];
      return record;
    },
    z.object({ ...shape, rekaman }),
  );
}

export const brainSummarySchema = z.object({
  inti: teks,
  tema: z.array(fromRecordings({ judul: teks, isi: teks }, "isi")),
  poinKunci: z.array(fromRecordings({ teks }, "teks")),
  peta: z.object({
    // Model kadang menulis konsep sebagai teks polos (nama saja) dan hubungan yang bukan objek;
    // keduanya diterima atau dibuang supaya satu butir janggal tidak menggagalkan seluruh summary.
    konsep: z.preprocess(
      (value) =>
        Array.isArray(value) ? value.map((k) => (typeof k === "string" ? { nama: k, definisi: "" } : k)) : value,
      z.array(z.object({ nama: teks, definisi: z.string().trim().default("") })),
    ),
    hubungan: z.preprocess(
      (value) => (Array.isArray(value) ? value.filter((h) => h && typeof h === "object") : value),
      z.array(z.object({ dari: teks, ke: teks, label: teks })),
    ),
  }),
  tindakLanjut: z.array(fromRecordings({ jenis: followUpKind, teks }, "teks")),
  /** Hubungan antartema lintas rekaman (docs/PLAN.md bagian 43). Kosong di summary brain lama. */
  keterkaitan: z.array(fromRecordings({ teks }, "teks")).default([]),
  /** Hal yang dikatakan berbeda antarrekaman, beserta mana yang terbaru (bagian 43). Kosong di summary brain lama. */
  perbedaan: z.array(fromRecordings({ teks }, "teks")).default([]),
  /** Ringkasan pendek isi brain, dipakai sebagai konteks AI pada pemrosesan berikutnya. */
  konteks: teks,
});
export type BrainSummary = z.infer<typeof brainSummarySchema>;

export const BRAIN_SUMMARY_EXAMPLE = {
  inti: "Rekaman di brain ini membahas perbaikan jalan dusun. Dana desa tersisa 95 juta, sedangkan pengecoran penuh butuh 180 juta, jadi bagian terparah dikerjakan dulu.",
  tema: [{ judul: "Biaya perbaikan jalan", isi: "Dana desa tidak cukup untuk seluruh jalan. Warga sepakat memulai dari 150 meter yang paling parah.", rekaman: [1, 2] }],
  poinKunci: [{ teks: "Pengecoran 150 meter bagian terparah dibiayai dana desa.", rekaman: [1] }],
  peta: {
    konsep: [
      { nama: "Jalan dusun", definisi: "Jalan dari pertigaan masjid sampai jembatan." },
      { nama: "Dana desa", definisi: "Anggaran desa untuk pembangunan." },
    ],
    hubungan: [{ dari: "Jalan dusun", ke: "Dana desa", label: "dibiayai" }],
  },
  tindakLanjut: [{ jenis: "keputusan", teks: "Gotong royong tiap Minggu mulai tanggal 9.", rekaman: [2] }],
  keterkaitan: [
    { teks: "Truk pasir yang lewat tiap hari mempercepat rusaknya jalan, jadi pengecoran perlu dibarengi batas tonase.", rekaman: [1, 3] },
  ],
  perbedaan: [{ teks: "Rekaman 1 menyebut kebutuhan 180 juta; rekaman 3, yang lebih baru, menyebut 165 juta setelah survei ulang.", rekaman: [1, 3] }],
  konteks: "Brain tentang perbaikan jalan dusun: dana desa 95 juta, kebutuhan 180 juta, pengecoran bertahap dimulai dari 150 meter terparah.",
};

/** Hasil pemeriksaan summary brain (docs/PLAN.md bagian 43): masalah yang harus diperbaiki saat tulis ulang. */
export const brainCheckSchema = z.object({
  masalah: z
    .array(
      z.object({
        bagian: z.string().trim().default(""),
        kutipan: z.string().trim().default(""),
        masalah: teks,
        perbaikan: z.string().trim().default(""),
      }),
    )
    .default([]),
  rekamanTerlewat: numberList(1).default([]),
});
export type BrainCheck = z.infer<typeof brainCheckSchema>;

export const BRAIN_CHECK_EXAMPLE = {
  masalah: [
    {
      bagian: "poinKunci",
      kutipan: "Dana desa tersisa 59 juta.",
      masalah: "Bahan rekaman 2 menyebut 95 juta, bukan 59 juta.",
      perbaikan: "Dana desa tersisa 95 juta.",
    },
  ],
  rekamanTerlewat: [4],
};

/** Balasan konfirmasi penyatuan konsep: nomor pasangan (mulai 1) yang dianggap sama. */
export const conceptMatchSchema = z.object({ sama: numberList(1).default([]) });

/** Balasan pemeriksaan saran koneksi: satu butir per kandidat (nomor mulai 1); yang tidak terkait boleh dilewati. */
const connectionItemSchema = z.object({
  nomor: z.coerce.number().int(),
  // z.coerce.boolean() mengubah "false" menjadi true, jadi nilai dibaca eksplisit; null/kosong berarti tidak terkait.
  terkait: z
    .union([z.boolean(), z.literal(1), z.literal(0), z.enum(["true", "false"]), z.null()])
    .optional()
    .transform((v) => v === true || v === 1 || v === "true"),
  // Untuk kandidat yang tidak terkait, model kadang mengisi null; teks yang terlalu panjang dipotong.
  topik: z.string().nullish().transform((v) => (v ?? "").trim().slice(0, 80)),
  alasan: z.string().nullish().transform((v) => (v ?? "").trim().slice(0, 300)),
});

/** Butir yang menyimpang dilewati satu per satu, supaya tidak membuang butir lain yang sah. */
export const connectionCheckSchema = z.object({
  saran: z
    .array(z.unknown())
    .default([])
    .transform((items) =>
      items.flatMap((item) => {
        const parsed = connectionItemSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      }),
    ),
});
export type ConnectionCheck = z.infer<typeof connectionCheckSchema>;
