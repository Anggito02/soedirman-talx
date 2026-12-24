import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

/** Kerangka Kelola Link: judul, tombol buat link, dan daftar link (docs/PLAN.md bagian 42). */
export default function KelolaLinkLoading() {
  return (
    <>
      <LoadingAnnouncement label="Memuat link berbagi" />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:px-8 lg:py-12">
        <div>
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-3 h-9 w-64 max-w-full" />
          <Skeleton className="mt-2 h-4 w-full max-w-lg" />
        </div>
        <Skeleton className="h-11 w-40" />
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col gap-2 px-5 py-4">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
