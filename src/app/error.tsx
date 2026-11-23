"use client";

import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";import { useT } from "@/lib/i18n/client";


/** Halaman galat untuk kegagalan yang tidak terduga (mis. database tidak terjangkau). */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center gap-5 px-5 py-10">
      <Logo />
      <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{t("Halaman ini gagal dimuat")}</h1>
      <p className="leading-relaxed text-muted-foreground">
        {t("Terjadi gangguan saat mengambil data. Rekaman dan ringkasanmu tidak hilang. Coba muat ulang; bila masih gagal, tunggu beberapa menit.")}</p>
      <div className="flex flex-wrap gap-3">
        <Button className="h-11 px-5" onClick={reset}>
          {t("Coba lagi")}</Button>
        <Button variant="outline" className="h-11 bg-card px-5" render={<Link href="/beranda" />}>
          {t("Ke beranda")}</Button>
      </div>
    </main>
  );
}
