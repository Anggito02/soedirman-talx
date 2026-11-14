import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Tidak ditemukan — Soedirman-Talx" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center gap-5 px-5 py-10">
      <Logo />
      <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat">Halaman tidak ditemukan</h1>
      <p className="leading-relaxed text-muted-foreground">
        Alamatnya mungkin salah, atau rekamannya sudah dihapus atau bukan milikmu.
      </p>
      <Button className="h-11 w-fit px-5" render={<Link href="/beranda" />}>
        Ke beranda
      </Button>
    </main>
  );
}
