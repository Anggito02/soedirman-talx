import { ID_T, INTL_LOCALE, type Translate } from "@/lib/i18n/locales";

/** Format tanggal dan durasi sesuai bahasa antarmuka. Aman dipakai di server dan browser. */

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" };
const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
};

export function formatDate(iso: string, t: Translate = ID_T): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[t.locale], DATE_OPTIONS).format(new Date(iso));
}

export function formatDateTime(iso: string, t: Translate = ID_T): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[t.locale], DATE_TIME_OPTIONS).format(new Date(iso));
}

/** "1 jam 5 menit", "12 menit", atau "40 detik" (dalam bahasa antarmuka). */
export function formatDuration(ms: number | null, t: Translate = ID_T): string {
  if (ms === null) return t("Durasi belum diketahui");
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return t("{n} detik", { n: totalSeconds });
  const minutes = Math.round(totalSeconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return t("{n} menit", { n: minutes });
  return rest === 0 ? t("{h} jam", { h: hours }) : t("{h} jam {m} menit", { h: hours, m: rest });
}
