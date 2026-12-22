import { z } from "zod";

/** Tab halaman rekaman, menurut urutan tampilnya (docs/PLAN.md bagian 40). */
export const RECORDING_TABS = [
  "poin-kunci",
  "tindak-lanjut",
  "uji-pemahaman",
  "peta",
  "konsep",
  "pembicara",
  "transkrip",
  "brain",
  "zona-berbahaya",
] as const;
export type RecordingTab = (typeof RECORDING_TABS)[number];

export const TAB_LABEL: Record<RecordingTab, string> = {
  "poin-kunci": "Poin Kunci",
  "tindak-lanjut": "Tindak Lanjut",
  "uji-pemahaman": "Uji Pemahaman",
  peta: "Peta Pengetahuan",
  konsep: "Daftar Konsep",
  pembicara: "Pembicara",
  transkrip: "Transkrip",
  brain: "Brain dan Rekap",
  "zona-berbahaya": "Zona Berbahaya",
};

/** Tab yang bisa dinyalakan atau dimatikan di pengaturan, menurut urutan tampilnya. */
export const OPTIONAL_TABS = ["tindak-lanjut", "uji-pemahaman", "peta", "konsep", "pembicara", "transkrip", "brain"] as const satisfies readonly RecordingTab[];
export type OptionalTab = (typeof OPTIONAL_TABS)[number];

/** Tab yang selalu tampil: Poin Kunci dan Zona Berbahaya. */
const isOptional = (tab: RecordingTab): tab is OptionalTab => (OPTIONAL_TABS as readonly RecordingTab[]).includes(tab);

const DEFAULT_ON: Record<OptionalTab, boolean> = {
  "tindak-lanjut": false,
  "uji-pemahaman": false,
  peta: true,
  konsep: true,
  pembicara: true,
  transkrip: true,
  brain: true,
};

export const TAB_HINT: Record<OptionalTab, string> = {
  "tindak-lanjut": "Keputusan, tugas, dan pertanyaan terbuka.",
  "uji-pemahaman": "Pertanyaan latihan untuk rekaman pembelajaran.",
  peta: "Mind map dan peta konsep.",
  konsep: "Konsep yang dibahas, dengan definisi dan hubungannya.",
  pembicara: "Lama bicara, ringkasan, dan ucapan tiap pembicara.",
  transkrip: "Transkrip lengkap dengan cap waktu.",
  brain: "Brain, saran koneksi, dan rekap suara.",
};

export type TabPrefs = Record<OptionalTab, boolean>;

/** Isian dari pengguna: hanya tab yang dikenal, masing-masing nyala atau mati. */
export const tabPrefsInput = z.object(
  Object.fromEntries(OPTIONAL_TABS.map((tab) => [tab, z.boolean().optional()])) as Record<OptionalTab, z.ZodOptional<z.ZodBoolean>>,
).strict();

/**
 * Membaca kolom jsonb per tab: nilai yang bukan boolean memakai bawaan, dan kunci tab lama yang sudah tidak dikenal
 * diabaikan, jadi pilihan lain tetap berlaku. Tidak pernah galat.
 */
export function readTabPrefs(value: unknown): TabPrefs {
  const saved: Record<string, unknown> = value !== null && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
  return Object.fromEntries(
    OPTIONAL_TABS.map((tab) => {
      const own = saved[tab];
      return [tab, typeof own === "boolean" ? own : DEFAULT_ON[tab]];
    }),
  ) as TabPrefs;
}

export function isTabOn(prefs: TabPrefs, tab: RecordingTab): boolean {
  return !isOptional(tab) || prefs[tab];
}

/**
 * Tab yang dibuka: yang diminta di alamat bila ada, lalu Transkrip untuk hasil pencarian, lalu tab pertama.
 * `available` sudah berurutan dan hanya memuat tab yang tampil.
 */
export function pickTab(available: readonly RecordingTab[], requested: string | undefined, focusSegment: boolean): RecordingTab | null {
  const asked = available.find((tab) => tab === requested);
  if (asked) return asked;
  if (focusSegment && available.includes("transkrip")) return "transkrip";
  return available[0] ?? null;
}
