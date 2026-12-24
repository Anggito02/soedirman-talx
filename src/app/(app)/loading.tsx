import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";
import { Spinner } from "@/components/ui/spinner";

/**
 * Kerangka cadangan untuk halaman berlogin yang belum punya kerangka sendiri (docs/PLAN.md bagian 42). Halaman baru
 * tetap wajib punya `loading.tsx` yang bentuknya mengikuti halamannya; ini hanya jaring pengaman.
 */
export default function AppLoading() {
  return (
    <>
      <LoadingAnnouncement label="Memuat halaman" />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-10 sm:px-8 lg:py-12">
        <div className="flex h-10 items-center gap-3">
          <Skeleton className="h-full w-56" />
          <Spinner className="size-5 text-muted-foreground" />
        </div>
        <Skeleton className="h-5 w-full max-w-xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </main>
    </>
  );
}
