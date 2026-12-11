import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { LinkPending } from "@/components/nav/link-pending";
import { getT } from "@/lib/i18n/server";

const linkClass =
  "tap inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-nila-pekat hover:bg-secondary sm:h-10";

/**
 * Nomor halaman sebuah daftar (docs/PLAN.md bagian 32): ‹ Sebelumnya · Halaman 2 dari 5 · Berikutnya ›. Tidak tampil
 * bila hanya satu halaman, kecuali alamatnya menunjuk halaman di luar jangkauan (mis. `?halaman=999`): "Sebelumnya" lalu
 * menuju halaman terakhir. `hrefOf` membuat alamat halaman tertentu (sebaiknya dengan `#id` daftar, supaya browser
 * menggulir ke awal daftar).
 */
export async function Pager({
  page,
  pageCount,
  hrefOf,
  label,
}: {
  page: number;
  pageCount: number;
  hrefOf: (page: number) => string;
  label: string;
}) {
  if (pageCount <= 1 && page <= 1) return null;
  const t = await getT();
  return (
    <nav aria-label={label} className="mt-4 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={hrefOf(Math.min(page - 1, pageCount))} className={linkClass} rel="prev">
          <ChevronLeft aria-hidden="true" className="size-4" />
          <LinkPending>{t("Sebelumnya")}</LinkPending>
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground">
        {t("Halaman {n} dari {total}", { n: Math.min(page, pageCount), total: pageCount })}
      </span>
      {page < pageCount ? (
        <Link href={hrefOf(page + 1)} className={linkClass} rel="next">
          <LinkPending>{t("Berikutnya")}</LinkPending>
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
