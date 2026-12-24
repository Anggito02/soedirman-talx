import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

/**
 * Kerangka bagian admin (docs/PLAN.md bagian 42). Tampil di dalam kerangka admin (judul dan menu bagian), jadi
 * berpindah antara Aplikasi API, Pengguna, dan Admin hanya mengganti isinya.
 */
export default function AdminLoading() {
  return (
    <section className="flex flex-col gap-4">
      <LoadingAnnouncement label="Memuat halaman admin" />
      <div>
        <Skeleton className="h-6 w-40" />
        <Skeleton className="mt-2 h-4 w-full max-w-xl" />
      </div>
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-56" />
            </div>
            <Skeleton className="h-9 w-28" />
          </div>
        ))}
      </div>
    </section>
  );
}
