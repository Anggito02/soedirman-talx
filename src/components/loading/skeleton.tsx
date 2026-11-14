import { cn } from "@/lib/utils";

/** Blok abu-abu pengganti isi yang sedang dimuat. Berdenyut pelan, kecuali pengguna meminta gerak dikurangi. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("rounded-md bg-secondary motion-safe:animate-pulse", className)} />;
}

/** Diumumkan ke pembaca layar saat kerangka halaman tampil. */
export function LoadingAnnouncement({ label }: { label: string }) {
  return (
    <p role="status" className="sr-only">
      {label}
    </p>
  );
}
