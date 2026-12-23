import Link from "next/link";
import { Suspense } from "react";
import { BrainCreate } from "@/components/brains/brain-create";
import { LinkPending } from "@/components/nav/link-pending";
import { Pager } from "@/components/nav/pager";
import { SearchBox } from "@/components/nav/search-box";
import { StatusBadge } from "@/components/recordings/status-badge";
import { SummaryRequestButton } from "@/components/recordings/summary-request";
import { Button } from "@/components/ui/button";
import { ListSkeleton } from "@/components/ui/skeleton";
import { getAccount } from "@/lib/account/bootstrap";
import { isDisabledAccountError } from "@/lib/db/client";
import { requirePageUser } from "@/lib/auth/page";
import { brainMeta } from "@/lib/brains/labels";
import { listBrainsPage } from "@/lib/brains/queries";
import { getT } from "@/lib/i18n/server";
import { hrefWith, pageParam, queryParam } from "@/lib/paging";
import { formatDate, formatDuration } from "@/lib/recordings/format";
import { listRecordings, SESSION_LABEL } from "@/lib/recordings/queries";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Beranda")} — Soedirman-Talx` };
}

type SearchParams = Record<string, string | string[] | undefined>;
type User = { id: string; databaseUrl: string };

/**
 * Beranda (docs/PLAN.md bagian 32): sapaan dan tombol tampil seketika; daftar rekaman dan daftar brain dimuat
 * terpisah (Suspense), masing-masing dengan kerangka abu-abu, pencarian judul, dan nomor halaman.
 */
export default async function BerandaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getT();
  const { user, databaseUrl } = await requirePageUser();
  const params = await searchParams;
  let account;
  try {
    account = await getAccount(databaseUrl, user);
  } catch (error) {
    // Akun yang dinonaktifkan admin ditolak database (docs/PLAN.md bagian 41); jelaskan, jangan tampilkan galat.
    if (!isDisabledAccountError(error)) throw error;
    return (
      <main className="mx-auto w-full max-w-2xl px-5 py-14 sm:px-8">
        <h1 className="text-2xl font-extrabold text-nila-pekat">{t("Akun ini dinonaktifkan")}</h1>
        <p className="mt-3 leading-relaxed text-muted-foreground">
          {t("Admin menonaktifkan akun ini, jadi rekaman dan brain-nya tidak bisa dibuka untuk sementara. Hubungi admin Soedirman-Talx bila menurutmu ini keliru.")}
        </p>
      </main>
    );
  }
  const firstName = account.profile.name.split(" ")[0];
  const me = { id: user.id, databaseUrl };

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{t("Halo, {nama}", { nama: firstName })}</h1>
          <p className="mt-2 text-muted-foreground sm:hidden">{user.email}</p>
        </div>
        <div className="flex gap-2">
          <Button className="h-11 gap-2 px-5" render={<Link href="/rekam" />}>
            <LinkPending>
              <span aria-hidden="true" className="size-2.5 rounded-full bg-kunyit" />
              {t("Rekam")}</LinkPending>
          </Button>
          <Button variant="outline" className="h-11 bg-card px-5" render={<Link href="/unggah" />}>
            <LinkPending>{t("Upload file")}</LinkPending>
          </Button>
        </div>
      </div>

      <section aria-labelledby="rekaman" className="mt-8 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="rekaman" className="text-xl font-bold text-nila-pekat">
            {t("Rekamanmu")}</h2>
          <SearchBox label={t("Cari judul rekaman")} placeholder={t("Cari judul rekaman…")} />
        </div>
        <Suspense fallback={<ListSkeleton rows={5} label={t("Memuat rekaman…")} />}>
          <RecordingList me={me} params={params} />
        </Suspense>
      </section>

      <section aria-labelledby="brain" className="mt-12">
        <h2 id="brain" className="text-xl font-bold text-nila-pekat">
          {t("Brain kamu")}</h2>
        <div className="mt-4">
          <Suspense fallback={<ListSkeleton rows={3} label={t("Memuat brain…")} />}>
            <BrainList me={me} params={params} />
          </Suspense>
        </div>
        <div className="mt-4">
          <BrainCreate />
        </div>
      </section>
    </main>
  );
}

async function RecordingList({ me, params }: { me: User; params: SearchParams }) {
  const t = await getT();
  const query = queryParam(params.q);
  const result = await listRecordings(me.databaseUrl, me.id, { query, page: pageParam(params.halaman) });

  if (result.total === 0 && !query) {
    return (
      <div className="rounded-2xl border border-dashed border-input bg-card px-6 py-10 sm:px-10">
        <div className="flex h-10 items-center gap-1" aria-hidden="true">
          {[30, 55, 80, 45, 100, 60, 35, 70, 50, 25].map((h, i) => (
            <span key={i} style={{ height: `${h}%` }} className={i === 4 ? "w-1.5 rounded-full bg-kunyit" : "w-1.5 rounded-full bg-input"} />
          ))}
        </div>
        <p className="mt-5 text-xl font-bold text-nila-pekat">{t("Belum ada rekaman")}</p>
        <p className="mt-2 max-w-xl leading-relaxed text-muted-foreground">
          {t("Rekam sesi langsung dari perangkat ini, atau upload file rekaman yang sudah ada. Beberapa menit setelah selesai, transkrip, ringkasan, dan peta pengetahuannya muncul di sini.")}</p>
      </div>
    );
  }
  if (result.items.length === 0) {
    return (
      <div>
        <p className="rounded-2xl border border-dashed border-input bg-card px-6 py-8 text-muted-foreground">
          {query ? t("Tidak ada rekaman dengan judul \"{kata}\".", { kata: query }) : t("Halaman ini kosong.")}
        </p>
        {/* Halaman di luar jangkauan (mis. `?halaman=999`): tautan kembali ke halaman terakhir. */}
        <Pager
          page={result.page}
          pageCount={result.pageCount}
          label={t("Halaman daftar rekaman")}
          hrefOf={(page) => `${hrefWith("/beranda", params, { halaman: page })}#rekaman`}
        />
      </div>
    );
  }
  return (
    <div>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {result.items.map((rec) => (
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
                  {t(SESSION_LABEL[rec.sessionType])}, {formatDate(rec.recordedAt, t)}, {formatDuration(rec.durationMs, t)}
                </span>
              </span>
              <StatusBadge status={rec.status} className="self-start sm:self-auto" />
            </Link>
            {rec.status === "transcribed" && (
              // Di luar tautan kartu, karena tombol tidak boleh berada di dalam tautan (docs/PLAN.md bagian 29).
              <SummaryRequestButton recordingId={rec.id} className="-mt-2 px-5 pb-4 sm:px-6" />
            )}
          </li>
        ))}
      </ul>
      <Pager
        page={result.page}
        pageCount={result.pageCount}
        label={t("Halaman daftar rekaman")}
        hrefOf={(page) => `${hrefWith("/beranda", params, { halaman: page })}#rekaman`}
      />
    </div>
  );
}

async function BrainList({ me, params }: { me: User; params: SearchParams }) {
  const t = await getT();
  const result = await listBrainsPage(me.databaseUrl, me.id, pageParam(params.halaman_brain));
  return (
    <div>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {result.items.map((brain) => (
          <li key={brain.id}>
            <Link
              href={`/brain/${brain.id}`}
              className="grid gap-x-8 gap-y-2 px-6 py-5 hover:bg-secondary/60 focus-visible:bg-secondary/60 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:items-center"
            >
              <span>
                <span className="flex items-center gap-2 font-bold text-nila-pekat">
                  <LinkPending>{brain.name}</LinkPending>
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{brainMeta(brain, t)}</span>
              </span>
              <span className="leading-relaxed text-foreground/85">
                {brain.type === "main"
                  ? t("Semua rekamanmu masuk ke sini.")
                  : brain.topic ||
                    brain.description ||
                    (brain.type === "collective" ? t("Brain bersama tim.") : t("Brain per topik."))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Pager
        page={result.page}
        pageCount={result.pageCount}
        label={t("Halaman daftar brain")}
        hrefOf={(page) => `${hrefWith("/beranda", params, { halaman_brain: page })}#brain`}
      />
    </div>
  );
}
