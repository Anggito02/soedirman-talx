import { cn } from "@/lib/utils";

/** Pengumuman pembaca layar butuh terjemahan di browser, jadi komponennya terpisah; kerangka tetap komponen server. */
export { LoadingAnnouncement } from "./loading-announcement";

/** Blok abu-abu pengganti isi yang sedang dimuat. Berdenyut pelan, kecuali pengguna meminta gerak dikurangi. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("rounded-md bg-secondary motion-safe:animate-pulse", className)} />;
}
