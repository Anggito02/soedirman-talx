"use client";

import { useLinkStatus } from "next/link";
import type { ReactNode } from "react";
import { Spinner } from "@/components/ui/spinner";import { useT } from "@/lib/i18n/client";


/**
 * Isi tautan yang menampilkan spinner selama halaman tujuan dimuat.
 * Harus berada di dalam <Link> (termasuk lewat `Button render={<Link />}`), karena status
 * tunggunya dibaca dari tautan terdekat.
 */
export function LinkPending({ children }: { children: ReactNode }) {
  const t = useT();
  const { pending } = useLinkStatus();
  return (
    <>
      {pending && <Spinner />}
      {children}
      {pending && <span className="sr-only">{t(", sedang memuat")}</span>}
    </>
  );
}
