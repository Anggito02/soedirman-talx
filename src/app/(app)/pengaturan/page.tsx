import { cookies } from "next/headers";
import { ThemeSettings } from "@/components/app/theme-settings";
import { requirePageUser } from "@/lib/auth/page";
import { readTheme, THEME_COOKIE } from "@/lib/theme/theme";

export const metadata = { title: "Pengaturan — Soedirman-Talx" };

/** Pengaturan pengguna (docs/PLAN.md bagian 22). Bahasa antarmuka menyusul di potongan berikutnya Fase 3b. */
export default async function PengaturanPage() {
  await requirePageUser();
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:px-8 lg:py-12">
      <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">Pengaturan</h1>
      <section aria-labelledby="tema" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5 sm:px-6">
        <div>
          <h2 id="tema" className="text-xl font-bold text-nila-pekat">
            Tampilan
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Mode terang atau gelap.</p>
        </div>
        <ThemeSettings initial={theme} />
      </section>
    </main>
  );
}
