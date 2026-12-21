import type { Translate } from "@/lib/i18n/locales";

/**
 * Teks progres pemrosesan disimpan alur pemrosesan dalam bahasa Indonesia (kolom `recordings.progress`) dan
 * diterjemahkan saat ditampilkan. Bagian yang berisi angka dicocokkan polanya lebih dulu.
 */

/** Teks progres tetap dari alur pemrosesan; didaftarkan supaya tes kamus memeriksa terjemahannya. */
export const PROGRESS_LABEL = [
  "Menunggu giliran",
  "Menunggu rekaman lain selesai ditranskripsi",
  "Mentranskripsi",
  "Mentranskripsi dan mengenali pembicara",
  "Menyusun ringkasan",
  "Menyusun bagian khusus",
] as const;

export function progressText(progress: string, t: Translate): string {
  let match = /^Mentranskripsi bagian (\d+) dari (\d+)$/.exec(progress);
  if (match) return t("Mentranskripsi bagian {n} dari {total}", { n: match[1], total: match[2] });
  match = /^Menyusun ringkasan: bagian (\d+) dari (\d+)$/.exec(progress);
  if (match) return t("Menyusun ringkasan: bagian {n} dari {total}", { n: match[1], total: match[2] });
  match = /^Merangkum Pembicara (\d+)$/.exec(progress);
  if (match) return t("Merangkum {nama}", { nama: t("Pembicara {n}", { n: match[1] }) });
  return t(progress);
}
