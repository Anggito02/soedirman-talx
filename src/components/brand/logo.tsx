import { cn } from "@/lib/utils";

/** Tanda: gelombang suara yang berakhir di satu simpul pengetahuan. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" className={cn("size-7", className)}>
      <rect width="28" height="28" rx="7" fill="var(--nila)" />
      <g stroke="#fff" strokeWidth="2.2" strokeLinecap="round">
        <path d="M6 12v4M10 9v10M14 11.5v5" />
      </g>
      <path d="M14 14h4" stroke="var(--kunyit)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="21" cy="14" r="2.6" fill="var(--kunyit)" />
    </svg>
  );
}

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={inverted ? "rounded-[7px] ring-1 ring-white/25" : undefined} />
      <span className={cn("text-[15px] font-bold tracking-tight whitespace-nowrap", inverted ? "text-white" : "text-nila-pekat")}>
        Record to Summary
      </span>
    </span>
  );
}
