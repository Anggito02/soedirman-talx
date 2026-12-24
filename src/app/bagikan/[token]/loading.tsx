import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

/** Kerangka link berbagi publik: judul, Inti, dan bagian summary (docs/PLAN.md bagian 42). */
export default function BagikanLoading() {
  return (
    <>
      <LoadingAnnouncement label="Memuat summary" />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-5 py-8 sm:px-8 lg:py-12">
        <div>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-3 h-10 w-full max-w-2xl" />
          <Skeleton className="mt-3 h-4 w-64" />
        </div>
        <Skeleton className="h-40 w-full rounded-2xl" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </main>
    </>
  );
}
