import { Logo } from "@/components/brand/logo";
import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";
import { Spinner } from "@/components/ui/spinner";

/** Tampil seketika saat beranda dibuka, selama sesi dan data akun dibaca. Bentuknya mengikuti beranda. */
export default function BerandaLoading() {
  return (
    <div className="min-h-screen">
      <LoadingAnnouncement label="Memuat beranda" />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <Logo />
          <div className="flex items-center gap-4">
            <div className="hidden flex-col items-end gap-1.5 sm:flex">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-10 w-20 rounded-lg" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:py-14">
        <div className="flex h-9 items-center gap-3 sm:h-10">
          <Skeleton className="h-full w-48" />
          <Spinner className="size-5 text-muted-foreground" />
        </div>
        {/* Email di bawah sapaan, hanya di layar HP (sama dengan beranda). */}
        <Skeleton className="mt-2 h-6 w-56 sm:hidden" />
        <div className="mt-8 rounded-2xl border border-dashed border-input bg-card px-6 py-10 sm:px-10">
          <Skeleton className="h-10 w-28" />
          <Skeleton className="mt-5 h-7 w-52" />
          {/* Paragraf: dua baris di layar lebar, empat sampai lima baris di HP. */}
          <div className="mt-2 flex max-w-xl flex-col gap-2 py-1">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full sm:w-3/4" />
            <Skeleton className="h-4 w-full sm:hidden" />
            <Skeleton className="h-4 w-2/3 sm:hidden" />
          </div>
        </div>
        <Skeleton className="mt-12 h-7 w-32" />
        <div className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {[0, 1].map((i) => (
            <div key={i} className="grid gap-x-8 gap-y-2 px-6 py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:items-center">
              <div>
                <Skeleton className="h-5 w-36" />
                <Skeleton className="mt-2 h-3.5 w-44" />
              </div>
              <Skeleton className="h-4 w-full" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
