import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { LanguageToggle } from "@/components/app/language-switch";
import { Logo } from "@/components/brand/logo";
import { getT } from "@/lib/i18n/server";


const BARS = 40;

function barHeight(i: number): number {
  const talk = Math.sin(i * 0.6) * 0.5 + Math.sin(i * 1.9 + 2) * 0.3 + Math.sin(i * 0.17) * 0.2;
  return Math.round((0.2 + Math.abs(talk) * 0.8) * (i % 13 === 7 ? 0.2 : 1) * 100);
}

/** Kerangka halaman masuk dan daftar: panel nila di kiri (layar lebar), formulir di kanan. */
export async function AuthShell({ children }: { children: ReactNode }) {
  const t = await getT();
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-nila-latar p-10 text-white lg:flex xl:p-14">
        <Link href="/" aria-label={t("Soedirman-Talx, halaman depan")} className="w-fit">
          <Logo inverted />
        </Link>
        <div>
          <div className="gelombang flex h-24 items-center gap-1" aria-hidden="true">
            {Array.from({ length: BARS }, (_, i) => (
              <span
                key={i}
                style={{ height: `${barHeight(i)}%`, "--i": i } as CSSProperties}
                className={i === 9 || i === 22 || i === 33 ? "w-full rounded-full bg-kunyit" : "w-full rounded-full bg-white/55"}
              />
            ))}
          </div>
          <p className="mt-10 max-w-md text-[2rem] leading-[1.15] font-extrabold tracking-[-0.03em]">
            {t("Setiap poin ringkasan menunjuk ke menit rekamannya.")}</p>
          <p className="mt-4 max-w-sm leading-relaxed text-white/70">
            {t("Kamu selalu bisa kembali mendengar sumbernya, jadi tidak perlu menebak apa yang sebenarnya dikatakan.")}</p>
        </div>
        <p className="text-sm text-white/55">{t("Dibangun untuk tim internal.")}</p>
      </aside>
      <main className="relative flex items-start justify-center px-5 py-8 sm:px-8 lg:items-center lg:py-12">
        <div className="absolute top-4 right-4">
          <LanguageToggle signedIn={false} />
        </div>
        {children}
      </main>
    </div>
  );
}
