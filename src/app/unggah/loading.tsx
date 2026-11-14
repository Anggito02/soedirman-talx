import { Logo } from "@/components/brand/logo";
import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

export default function Loading() {
  return (
    <div className="min-h-screen">
      <LoadingAnnouncement label="Memuat halaman unggah" />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Logo />
          <Skeleton className="h-10 w-20 rounded-lg" />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-5 py-10 sm:px-8 lg:py-14">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-5 w-full max-w-xl" />
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      </main>
    </div>
  );
}
