import Link from "next/link";
import { LinkPending } from "@/components/nav/link-pending";
import { StatusBadge } from "@/components/recordings/status-badge";
import { Button } from "@/components/ui/button";
import { BrainCreate } from "@/components/brains/brain-create";
import { getAccount } from "@/lib/account/bootstrap";
import { requirePageUser } from "@/lib/auth/page";
import { listBrains } from "@/lib/brains/queries";
import { formatDate, formatDuration } from "@/lib/recordings/format";
import { listRecordings, SESSION_LABEL } from "@/lib/recordings/queries";

export const metadata = { title: "Beranda — Soedirman-Talx" };

export default async function BerandaPage() {
  const { user, databaseUrl } = await requirePageUser();
  const [account, recordings, brainList] = await Promise.all([
    getAccount(databaseUrl, user),
    listRecordings(databaseUrl, user.id),
    listBrains(databaseUrl, user.id),
  ]);
  const firstName = account.profile.name.split(" ")[0];

  return (
    <>
      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">Halo, {firstName}</h1>
            <p className="mt-2 text-muted-foreground sm:hidden">{user.email}</p>
          </div>
          <div className="flex gap-2">
            <Button className="h-11 gap-2 px-5" render={<Link href="/rekam" />}>
              <LinkPending>
                <span aria-hidden="true" className="size-2.5 rounded-full bg-kunyit" />
                Rekam
              </LinkPending>
            </Button>
            <Button variant="outline" className="h-11 bg-card px-5" render={<Link href="/unggah" />}>
              <LinkPending>Unggah file</LinkPending>
            </Button>
          </div>
        </div>

        <section aria-labelledby="rekaman" className="mt-8">
          <h2 id="rekaman" className="sr-only">
            Rekaman
          </h2>
          {recordings.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-input bg-card px-6 py-10 sm:px-10">
              <div className="flex h-10 items-center gap-1" aria-hidden="true">
                {[30, 55, 80, 45, 100, 60, 35, 70, 50, 25].map((h, i) => (
                  <span key={i} style={{ height: `${h}%` }} className={i === 4 ? "w-1.5 rounded-full bg-kunyit" : "w-1.5 rounded-full bg-input"} />
                ))}
              </div>
              <p className="mt-5 text-xl font-bold text-nila-pekat">Belum ada rekaman</p>
              <p className="mt-2 max-w-xl leading-relaxed text-muted-foreground">
                Rekam sesi langsung dari perangkat ini, atau unggah file rekaman yang sudah ada. Beberapa menit setelah
                selesai, transkrip, ringkasan, dan peta pengetahuannya muncul di sini.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {recordings.map((rec) => (
                <li key={rec.id}>
                  <Link
                    href={`/rekaman/${rec.id}`}
                    className="flex flex-col gap-1.5 px-5 py-4 hover:bg-secondary/60 focus-visible:bg-secondary/60 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 truncate font-bold text-nila-pekat">
                        <LinkPending>{rec.title}</LinkPending>
                      </span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">
                        {SESSION_LABEL[rec.sessionType]}, {formatDate(rec.recordedAt)}, {formatDuration(rec.durationMs)}
                      </span>
                    </span>
                    <StatusBadge status={rec.status} className="self-start sm:self-auto" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="brain" className="mt-12">
          <h2 id="brain" className="text-xl font-bold text-nila-pekat">
            Brain kamu
          </h2>
          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {brainList.map((brain) => (
              <li key={brain.id}>
                <Link
                  href={`/brain/${brain.id}`}
                  className="grid gap-x-8 gap-y-2 px-6 py-5 hover:bg-secondary/60 focus-visible:bg-secondary/60 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:items-center"
                >
                  <span>
                    <span className="flex items-center gap-2 font-bold text-nila-pekat">
                      <LinkPending>{brain.name}</LinkPending>
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">
                      {brain.type === "main" ? "Main Brain, " : "Private Brain, "}
                      {brain.recordingCount} rekaman, dilihat oleh: hanya kamu
                    </span>
                  </span>
                  <span className="leading-relaxed text-foreground/85">
                    {brain.type === "main"
                      ? "Semua rekamanmu masuk ke sini."
                      : brain.topic || brain.description || "Brain per topik."}
                  </span>
                </Link>
              </li>
            ))}
            <li className="grid gap-x-8 gap-y-2 px-6 py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:items-center">
              <div>
                <p className="font-bold text-nila-pekat">{account.workspace.name}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">Workspace, dilihat oleh: kamu (admin)</p>
              </div>
              <p className="leading-relaxed text-foreground/85">Tempat collective brain bersama tim. Undangan anggota menyusul.</p>
            </li>
          </ul>
          <div className="mt-4">
            <BrainCreate />
          </div>
        </section>
      </main>
    </>
  );
}
