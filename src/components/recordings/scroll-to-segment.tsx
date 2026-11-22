"use client";

import { useEffect } from "react";

/**
 * Menggulir ke bagian transkrip yang dibuka dari hasil pencarian. Tanda `#segmen-N` di alamat diproses browser sebelum
 * isi halaman selesai dimuat, jadi pengguliran dilakukan setelah halaman tampil.
 */
export function ScrollToSegment({ seq }: { seq: number }) {
  useEffect(() => {
    const element = document.getElementById(`segmen-${seq}`);
    if (!element) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
  }, [seq]);
  return null;
}
