"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Menu bagian halaman admin; bagian yang sedang dibuka ditandai. */
export function AdminNav({ sections }: { sections: Array<{ href: string; label: string }> }) {
  const t = useT();
  const pathname = usePathname();
  return (
    <nav aria-label={t("Bagian admin")} className="-mx-5 flex gap-1 overflow-x-auto border-b border-border px-5 [scrollbar-width:none] sm:-mx-8 sm:px-8">
      {sections.map((s) => {
        const current = pathname === s.href || pathname.startsWith(`${s.href}/`);
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "tap -mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition-colors",
              current ? "border-kunyit text-nila-pekat" : "border-transparent text-muted-foreground hover:text-nila-pekat",
            )}
          >
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}
