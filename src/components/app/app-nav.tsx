"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkPending } from "@/components/nav/link-pending";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";


const NAV = [
  { href: "/beranda", label: "Beranda" },
  { href: "/rekam", label: "Rekam" },
  { href: "/unggah", label: "Upload" },
] as const;

/** Menu utama; halaman yang aktif dibaca dari alamat, jadi header bisa dipakai bersama semua halaman. */
export function AppNav({ variant }: { variant: "top" | "bottom" }) {
  const t = useT();
  const pathname = usePathname();
  const top = variant === "top";
  return (
    <nav
      aria-label={t("Menu utama")}
      className={top ? "hidden items-center gap-1 md:flex" : "flex border-t border-border md:hidden"}
    >
      {NAV.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              top
                ? "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-nila-pekat"
                : "inline-flex flex-1 items-center justify-center gap-1.5 py-2.5 text-sm font-semibold text-muted-foreground",
              active && (top ? "bg-secondary text-nila-pekat" : "text-nila-pekat shadow-[inset_0_-2px_0_var(--nila)]"),
            )}
          >
            <LinkPending>{t(item.label)}</LinkPending>
          </Link>
        );
      })}
    </nav>
  );
}
