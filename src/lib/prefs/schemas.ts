import { z } from "zod";

/** Preferensi summary pengguna (docs/PLAN.md bagian 5, `brains.summary_prefs`): seberapa rinci dan apa yang diutamakan. */
export const DETAIL_LEVELS = ["ringkas", "sedang", "rinci"] as const;
export type DetailLevel = (typeof DETAIL_LEVELS)[number];

export const DETAIL_LABEL: Record<DetailLevel, string> = {
  ringkas: "Ringkas: hanya yang terpenting",
  sedang: "Sedang: seimbang",
  rinci: "Rinci: sebanyak mungkin yang dibahas",
};

export const summaryPrefsSchema = z.object({
  detail: z.enum(DETAIL_LEVELS).default("sedang"),
  /** Hal yang ingin diutamakan, mis. "keputusan dan angka anggaran". Teks bebas milik pengguna. */
  fokus: z.string().trim().max(300, "Fokus paling panjang 300 huruf.").default(""),
  /** Profil pengetahuan: yang sudah dikuasai pengguna, supaya tidak dijelaskan ulang (docs/PLAN.md bagian 9). */
  dikuasai: z.string().trim().max(600, "Profil pengetahuan paling panjang 600 huruf.").default(""),
});
export type SummaryPrefs = z.infer<typeof summaryPrefsSchema>;

export const DEFAULT_PREFS: SummaryPrefs = { detail: "sedang", fokus: "", dikuasai: "" };

/** Membaca preferensi dari kolom jsonb; isi yang rusak atau kosong menjadi bawaan, tidak pernah galat. */
export function readPrefs(value: unknown): SummaryPrefs {
  const parsed = summaryPrefsSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : DEFAULT_PREFS;
}
