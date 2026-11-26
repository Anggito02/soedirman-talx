import { ID_T, type Translate } from "@/lib/i18n/locales";
import type { Khusus, SummaryLayers } from "@/lib/pipeline/schemas";

/** Tampilan pembicara (docs/PLAN.md bagian 19). Fungsi murni, dipakai di server dan browser. */

/**
 * Warna pembeda pembicara: token `--pembicara-1` sampai `--pembicara-8` di `globals.css`, yang punya nilai sendiri di
 * mode terang dan gelap (docs/PLAN.md bagian 34), jadi tetap kontras di atas kartu pada kedua mode.
 */
export const SPEAKER_COLOR_COUNT = 8;

export const speakerColor = (speaker: number) => `var(--pembicara-${(speaker % SPEAKER_COLOR_COUNT) + 1})`;

export type SpeakerNames = ReadonlyMap<number, string>;

export function namesOf(speakers: Array<{ speaker: number; name: string | null }>): SpeakerNames {
  return new Map(speakers.flatMap((s) => (s.name ? [[s.speaker, s.name] as const] : [])));
}

/** Nama yang diberikan pengguna, atau label bawaan "Pembicara N". */
export const speakerName = (names: SpeakerNames, speaker: number, t: Translate = ID_T) =>
  names.get(speaker) ?? t("Pembicara {n}", { n: speaker + 1 });

/**
 * Mengganti label bawaan ("Pembicara 2") di teks buatan AI dengan nama yang sudah diberikan pengguna.
 * Label tanpa nama dibiarkan.
 */
export function withSpeakerNames(text: string, names: SpeakerNames): string {
  if (names.size === 0) return text;
  return text.replace(/\bPembicara (\d+)\b/g, (match, n: string) => names.get(Number(n) - 1) ?? match);
}

/** Label bawaan "Pembicara N" di teks summary diganti nama yang sudah diberikan pengguna. */
export function nameLayers(layers: SummaryLayers, names: SpeakerNames): SummaryLayers {
  const n = (text: string) => withSpeakerNames(text, names);
  return {
    inti: n(layers.inti),
    poinKunci: layers.poinKunci.map((p) => ({ ...p, teks: n(p.teks) })),
    topik: layers.topik.map((t) => ({ ...t, judul: n(t.judul), isi: n(t.isi) })),
    peta: {
      konsep: layers.peta.konsep.map((k) => ({ nama: n(k.nama), definisi: n(k.definisi) })),
      hubungan: layers.peta.hubungan.map((h) => ({ dari: n(h.dari), ke: n(h.ke), label: n(h.label) })),
    },
    tindakLanjut: layers.tindakLanjut.map((t) => ({ ...t, teks: n(t.teks) })),
    khusus: layers.khusus && nameKhusus(layers.khusus, n),
  };
}

function nameKhusus(khusus: Khusus, n: (text: string) => string): Khusus {
  switch (khusus.jenis) {
    case "learning":
      return {
        ...khusus,
        ujiDiri: khusus.ujiDiri.map((q) => ({ ...q, pertanyaan: n(q.pertanyaan), jawaban: n(q.jawaban) })),
        contoh: khusus.contoh?.map((c) => ({ ...c, konsep: n(c.konsep), teks: n(c.teks) })),
      };
    case "interview":
      return {
        ...khusus,
        // Kutipan adalah ucapan asli, jadi tidak diubah.
        tema: khusus.tema.map((t) => ({ ...t, judul: n(t.judul), ringkas: n(t.ringkas), kode: t.kode?.map((k) => ({ ...k, label: n(k.label) })) })),
        perbedaan: khusus.perbedaan.map((p) => ({ ...p, teks: n(p.teks) })),
      };
    case "meeting": {
      const named = (items: Array<{ teks: string; sumber: number[] }>) => items.map((x) => ({ ...x, teks: n(x.teks) }));
      return {
        ...khusus,
        tugas: khusus.tugas.map((t) => ({ ...t, apa: n(t.apa), siapa: n(t.siapa) })),
        isu: khusus.isu?.map((i) => ({
          ...i,
          pertanyaan: n(i.pertanyaan),
          usulan: i.usulan.map((u) => ({ ...u, teks: n(u.teks), oleh: n(u.oleh), pro: named(u.pro), kontra: named(u.kontra) })),
          keputusan: named(i.keputusan),
        })),
      };
    }
  }
}

export interface TimeRange {
  startMs: number;
  endMs: number;
}

/** Rentang yang jaraknya sesempit ini digabung, supaya pemutaran tidak tersendat di antara kalimat. */
const MERGE_GAP_MS = 1_500;

export function mergeRanges(ranges: TimeRange[]): TimeRange[] {
  const sorted = [...ranges].sort((a, b) => a.startMs - b.startMs);
  const merged: TimeRange[] = [];
  for (const range of sorted) {
    const last = merged.at(-1);
    if (last && range.startMs - last.endMs <= MERGE_GAP_MS) last.endMs = Math.max(last.endMs, range.endMs);
    else merged.push({ ...range });
  }
  return merged;
}
