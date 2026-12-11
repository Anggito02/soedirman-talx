import { Spinner } from "@/components/ui/spinner";
import { STATUS_LABEL } from "@/lib/recordings/queries";
import { WORKING_STATUSES, type RecordingStatus } from "@/lib/recordings/status";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

const STYLE: Record<RecordingStatus, string> = {
  uploading: "bg-accent text-accent-foreground",
  queued: "bg-secondary text-secondary-foreground",
  transcribing: "bg-secondary text-secondary-foreground",
  summarizing: "bg-secondary text-secondary-foreground",
  done: "bg-daun/10 text-daun",
  failed: "bg-destructive/10 text-destructive",
  // Menunggu tombol "Buat summary" (docs/PLAN.md bagian 29).
  transcribed: "bg-accent text-accent-foreground",
};

const WORKING: readonly RecordingStatus[] = WORKING_STATUSES;

export async function StatusBadge({ status, className }: { status: RecordingStatus; className?: string }) {
  const t = await getT();
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold",
        STYLE[status],
        className,
      )}
    >
      {WORKING.includes(status) && <Spinner className="size-3" />}
      {t(STATUS_LABEL[status])}
    </span>
  );
}
