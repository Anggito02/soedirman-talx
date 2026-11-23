import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/server";
import { Logo } from "@/components/brand/logo";
import { Specimen } from "@/components/brand/specimen";
import { LinkPending } from "@/components/nav/link-pending";
import { LanguageToggle } from "@/components/app/language-switch";
import { Button } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";


const steps = [
  {
    title: "Rekam atau upload",
    text: "Rekam langsung dari HP atau laptop, atau upload file rekaman yang sudah ada. Sesi berjam-jam tetap bisa.",
  },
  {
    title: "Aplikasi menyusun hasilnya",
    text: "Setelah rekaman selesai, kamu mendapat transkrip, ringkasan berlapis, dan peta konsepnya dalam bahasa Indonesia.",
  },
  {
    title: "Kumpulkan dalam brain",
    text: "Gabungkan beberapa rekaman dalam satu topik. Aplikasi menyarankan rekaman mana yang saling berhubungan.",
  },
];

const brains = [
  {
    name: "Main Brain",
    who: "Hanya kamu",
    text: "Dasar pengetahuanmu: bidang, istilah, dan hal yang sudah kamu kuasai. Ringkasan menyesuaikan diri dengannya.",
  },
  {
    name: "Private Brain",
    who: "Hanya kamu",
    text: "Satu brain untuk satu topik pribadi, misalnya satu mata kuliah atau satu rangkaian interview.",
  },
  {
    name: "Collective Brain",
    who: "Anggota yang kamu undang",
    text: "Pengetahuan bersama tim. Rekaman baru masuk ke sini kalau pemiliknya sendiri yang menambahkannya.",
  },
];

/** Halaman depan untuk tamu. Pengguna yang sesinya masih berlaku langsung dibawa ke beranda. */
export default async function Home() {
  const t = await getT();
  if (await getSessionUser()) redirect("/beranda");
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" aria-label={t("Soedirman-Talx, halaman depan")}>
          <Logo />
        </Link>
        <nav className="flex items-center gap-1.5">
          <LanguageToggle signedIn={false} />
          <Button variant="ghost" className="hidden h-10 px-3.5 text-sm sm:inline-flex" render={<Link href="/masuk" />}>
            <LinkPending>{t("Masuk")}</LinkPending>
          </Button>
          <Button className="h-10 px-4 text-sm" render={<Link href="/daftar" />}>
            <LinkPending>{t("Buat akun")}</LinkPending>
          </Button>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid w-full max-w-6xl gap-10 px-5 pt-8 pb-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:gap-14 lg:pt-14 lg:pb-24">
          <div>
            <h1 className="text-[2.5rem] leading-[1.05] font-extrabold tracking-[-0.035em] text-nila-pekat sm:text-6xl lg:text-[4rem]">
              {t("Sesi dua jam, dipahami dalam dua menit.")}</h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-muted-foreground">
              {t("Rekam sesi belajar, interview, atau rapat. Aplikasi menyusun ringkasan dan peta pengetahuannya, dan setiap poin menunjuk ke menit rekaman tempat hal itu dibicarakan.")}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button className="h-12 px-6 text-base" render={<Link href="/daftar" />}>
                <LinkPending>{t("Buat akun")}</LinkPending>
              </Button>
              <Button variant="outline" className="h-12 bg-card px-6 text-base" render={<Link href="/masuk" />}>
                <LinkPending>{t("Masuk")}</LinkPending>
              </Button>
            </div>
            <p className="mt-5 text-sm text-muted-foreground">
              {t("Fitur rekam dan upload sedang dibangun. Akun yang dibuat sekarang langsung siap dipakai begitu rilis.")}</p>
          </div>
          <Specimen />
        </section>

        <section className="border-y border-border bg-card">
          <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 className="max-w-xl text-3xl leading-tight font-extrabold tracking-[-0.025em] text-nila-pekat">
              {t("Dari tombol rekam sampai pengetahuan yang bisa dicari")}</h2>
            <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
              {steps.map((step, i) => (
                <li key={t(step.title)} className="border-t-2 border-nila pt-5">
                  <span className="text-sm font-bold tabular-nums text-accent-foreground">{t("Langkah")}{" "}{i + 1}</span>
                  <h3 className="mt-1.5 text-lg font-bold text-nila-pekat">{t(step.title)}</h3>
                  <p className="mt-2 leading-relaxed text-muted-foreground">{t(step.text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14 lg:py-20">
          <div>
            <h2 className="text-3xl leading-tight font-extrabold tracking-[-0.025em] text-nila-pekat">
              {t("Tiga jenis brain, satu aturan privasi")}</h2>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              {t("Rekamanmu selalu milikmu dulu. Orang lain baru bisa melihatnya kalau kamu sendiri menaruhnya di brain bersama.")}</p>
          </div>
          <dl className="divide-y divide-border border-y border-border">
            {brains.map((brain) => (
              <div key={brain.name} className="grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[11rem_1fr]">
                <dt>
                  <span className="block font-bold text-nila-pekat">{brain.name}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{t("Dilihat:")}{" "}{t(brain.who)}</span>
                </dt>
                <dd className="leading-relaxed text-foreground/85">{t(brain.text)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted-foreground sm:px-8">
          <Logo />
          <p>{t("Dibangun untuk tim internal.")}</p>
        </div>
      </footer>
    </div>
  );
}
