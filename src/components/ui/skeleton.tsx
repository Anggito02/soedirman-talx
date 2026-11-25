import { cn } from "@/lib/utils";

/** Kotak abu-abu berdenyut sebagai pengganti isi yang masih dimuat (docs/PLAN.md bagian 32). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("rounded-md bg-secondary motion-safe:animate-pulse", className)} />;
}

/** Kerangka daftar berbingkai: satu baris judul dan keterangan per item. */
export function ListSkeleton({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 px-5 py-4 sm:px-6">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

/** Kerangka satu blok isi (summary, panel, peta). */
export function BlockSkeleton({ label, className }: { label: string; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn("flex flex-col gap-3 rounded-2xl border border-border bg-card px-6 py-6", className)}>
      <Skeleton className="h-4 w-1/4" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
      <Skeleton className="h-3 w-2/3" />
    </div>
  );
}
