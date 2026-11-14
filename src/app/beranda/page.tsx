import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Logo } from "@/components/brand/logo";
import { ensureAccount } from "@/lib/account/bootstrap";
import { getSessionUser } from "@/lib/auth/server";

export const metadata = { title: "Beranda — Record to Summary" };

export default async function BerandaPage() {
  const user = await getSessionUser();
  if (!user) redirect("/masuk");

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL belum diisi");
  const account = await ensureAccount(databaseUrl, user);
  const firstName = account.profile.name.split(" ")[0];

  const brains = [
    {
      name: account.mainBrain.name,
      kind: "Main Brain",
      who: "hanya kamu",
      text: "Dasar pengetahuan pribadimu. Ringkasan akan menyesuaikan diri dengan isinya.",
    },
    {
      name: account.workspace.name,
      kind: "Workspace",
      who: "kamu (admin)",
      text: "Tempat collective brain bersama tim. Undangan anggota menyusul.",
    },
  ];

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <Link href="/beranda" aria-label="Record to Summary, beranda">
            <Logo />
          </Link>
          <div className="flex items-center gap-4">
            <p className="hidden text-right text-sm leading-tight sm:block">
              <span className="block font-bold text-nila-pekat">{account.profile.name}</span>
              <span className="block text-muted-foreground">{user.email}</span>
            </p>
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:py-14">
        <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">Halo, {firstName}</h1>
        <p className="mt-2 text-muted-foreground sm:hidden">{user.email}</p>

        <section aria-labelledby="rekaman" className="mt-8 rounded-2xl border border-dashed border-input bg-card px-6 py-10 sm:px-10">
          <div className="flex h-10 items-center gap-1" aria-hidden="true">
            {[30, 55, 80, 45, 100, 60, 35, 70, 50, 25].map((h, i) => (
              <span key={i} style={{ height: `${h}%` }} className={i === 4 ? "w-1.5 rounded-full bg-kunyit" : "w-1.5 rounded-full bg-input"} />
            ))}
          </div>
          <h2 id="rekaman" className="mt-5 text-xl font-bold text-nila-pekat">
            Belum ada rekaman
          </h2>
          <p className="mt-2 max-w-xl leading-relaxed text-muted-foreground">
            Fitur rekam dan unggah sedang dibangun. Begitu tersedia, rekaman pertamamu muncul di sini lengkap dengan
            transkrip, ringkasan, dan peta pengetahuannya.
          </p>
        </section>

        <section aria-labelledby="brain" className="mt-12">
          <h2 id="brain" className="text-xl font-bold text-nila-pekat">
            Brain kamu
          </h2>
          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {brains.map((brain) => (
              <li key={brain.kind} className="grid gap-x-8 gap-y-2 px-6 py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:items-center">
                <div>
                  <p className="font-bold text-nila-pekat">{brain.name}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {brain.kind === brain.name ? "" : `${brain.kind}, `}dilihat oleh: {brain.who}
                  </p>
                </div>
                <p className="leading-relaxed text-foreground/85">{brain.text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
