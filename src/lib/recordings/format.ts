/** Format tanggal dan durasi untuk tampilan berbahasa Indonesia. Aman dipakai di server dan browser. */

const DATE = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
const DATE_TIME = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}

/** "1 jam 5 menit", "12 menit", atau "40 detik". */
export function formatDuration(ms: number | null): string {
  if (ms === null) return "Durasi belum diketahui";
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds} detik`;
  const minutes = Math.round(totalSeconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${minutes} menit`;
  return rest === 0 ? `${hours} jam` : `${hours} jam ${rest} menit`;
}
