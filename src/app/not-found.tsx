import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";


export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Tidak ditemukan")} — Soedirman-Talx` };
}

export default async function NotFound() {
  const t = await getT();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center gap-5 px-5 py-10">
      <Logo />
      <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">{t("Halaman tidak ditemukan")}</h1>
      <p className="leading-relaxed text-muted-foreground">
        {t("Alamatnya mungkin salah, atau rekamannya sudah dihapus atau bukan milikmu.")}</p>
      <Button className="h-11 w-fit px-5" render={<Link href="/beranda" />}>
        {t("Ke beranda")}</Button>
    </main>
  );
}
