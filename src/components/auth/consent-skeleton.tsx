import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

/** Kerangka kartu di halaman tanpa kerangka aplikasi (undangan, persetujuan OAuth); docs/PLAN.md bagian 42. */
export function CardPageSkeleton({ label }: { label: string }) {
  return (
    <div className="flex w-full max-w-md flex-col gap-6">
      <LoadingAnnouncement label={label} />
      <div>
        <Skeleton className="h-4 w-36" />
        <Skeleton className="mt-2 h-9 w-full" />
        <Skeleton className="mt-2 h-9 w-2/3" />
      </div>
      <Skeleton className="h-36 w-full rounded-2xl" />
      <div className="flex gap-3">
        <Skeleton className="h-11 flex-1" />
        <Skeleton className="h-11 flex-1" />
      </div>
    </div>
  );
}
