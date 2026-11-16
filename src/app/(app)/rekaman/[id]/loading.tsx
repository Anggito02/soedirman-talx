import { Logo } from "@/components/brand/logo";
import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";
import { Spinner } from "@/components/ui/spinner";

/** Kerangka halaman rekaman selama data dan ringkasannya dibaca. */
export default function RekamanLoading() {
  return (
    <div className="min-h-screen">
      <LoadingAnnouncement label="Memuat rekaman" />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Logo />
          <Skeleton className="h-10 w-20 rounded-lg" />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-5 py-10 sm:px-8 lg:py-12">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-5 w-32" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-72 max-w-full" />
            <Spinner className="size-5 text-muted-foreground" />
          </div>
          <Skeleton className="h-6 w-96 max-w-full" />
        </div>
        <Skeleton className="h-36 w-full rounded-2xl" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-7 w-40" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
      </main>
    </div>
  );
}
