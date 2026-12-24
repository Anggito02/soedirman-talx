import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

/** Kerangka Pengaturan: judul dan kartu bagian, mengikuti halamannya (docs/PLAN.md bagian 42). */
export default function PengaturanLoading() {
  return (
    <>
      <LoadingAnnouncement label="Memuat pengaturan" />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:px-8 lg:py-12">
        <Skeleton className="h-9 w-48 sm:h-10" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
            <div>
              <Skeleton className="h-6 w-40" />
              <Skeleton className="mt-2 h-4 w-64 max-w-full" />
            </div>
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
        ))}
      </main>
    </>
  );
}
