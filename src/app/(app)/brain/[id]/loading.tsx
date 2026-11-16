import { LoadingAnnouncement, Skeleton } from "@/components/loading/skeleton";

export default function BrainLoading() {
  return (
    <>
      <LoadingAnnouncement label="Memuat brain" />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-5 py-10 sm:px-8 lg:py-12">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-10 w-72 max-w-full" />
          <Skeleton className="h-6 w-96 max-w-full" />
        </div>
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </main>
    </>
  );
}
