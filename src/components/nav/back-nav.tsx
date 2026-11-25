import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { LinkPending } from "@/components/nav/link-pending";
import { getT } from "@/lib/i18n/server";

export interface Crumb {
  label: string;
  /** Kosong untuk halaman yang sedang dibuka (selalu yang terakhir). */
  href?: string;
}

/**
 * Navigasi kembali (docs/PLAN.md bagian 32): breadcrumb di layar besar, tombol chevron ke halaman induk di layar kecil
 * dan sedang. `backLabel` mengganti teks tombol chevron bila nama induknya kurang jelas (mis. "Semua rekaman").
 */
export async function BackNav({ trail, backLabel }: { trail: Crumb[]; backLabel?: string }) {
  const t = await getT();
  const parent = [...trail].reverse().find((c) => c.href);
  return (
    <nav aria-label={t("Lokasi halaman")}>
      {parent?.href && (
        <Link
          href={parent.href}
          className="tap inline-flex h-11 max-w-full items-center gap-1.5 rounded-lg border border-border bg-card pr-3.5 pl-2 text-sm font-semibold text-nila-pekat hover:bg-secondary lg:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">
            <LinkPending>{backLabel ?? parent.label}</LinkPending>
          </span>
        </Link>
      )}
      <ol className="hidden min-w-0 items-center gap-1.5 text-sm lg:flex">
        {trail.map((crumb, i) => (
          <li key={`${i}-${crumb.label}`} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />}
            {crumb.href ? (
              <Link
                href={crumb.href}
                className="tap inline-flex max-w-[22rem] items-center gap-1.5 truncate rounded font-semibold text-muted-foreground hover:text-nila-pekat hover:underline"
              >
                <LinkPending>{crumb.label}</LinkPending>
              </Link>
            ) : (
              <span aria-current="page" className="max-w-[28rem] truncate font-semibold text-nila-pekat">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
