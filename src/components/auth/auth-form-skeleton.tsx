import { Logo } from "@/components/brand/logo";
import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

/** Kerangka formulir masuk dan daftar, ditampilkan di dalam AuthShell selama halaman dimuat. */
export function AuthFormSkeleton({ fields, label }: { fields: number; label: string }) {
  return (
    <div className="w-full max-w-[25rem]">
      <LoadingAnnouncement label={label} />
      <Logo className="lg:hidden" />
      <Skeleton className="mt-8 h-9 w-56 lg:mt-0" />
      <Skeleton className="mt-3 h-4 w-72" />
      <div className="mt-8 flex flex-col gap-5">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-11 w-full rounded-lg" />
          </div>
        ))}
        <Skeleton className="mt-1 h-12 w-full rounded-lg" />
      </div>
    </div>
  );
}
