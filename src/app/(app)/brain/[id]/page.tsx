import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DangerZone } from "@/components/app/danger-zone";
import { BrainSearch } from "@/components/brains/brain-search";
import { BrainSettings } from "@/components/brains/brain-settings";
import { BrainSummaryPanel } from "@/components/brains/brain-summary-panel";
import { BrainSummaryView } from "@/components/brains/brain-summary-view";
import { GlossaryPanel } from "@/components/brains/glossary-panel";
import { MembersPanel } from "@/components/brains/members-panel";
import { SummaryPrefsPanel } from "@/components/brains/summary-prefs-panel";
import { SummaryFeedback } from "@/components/feedback/summary-feedback";
import { BackNav } from "@/components/nav/back-nav";
import { LinkPending } from "@/components/nav/link-pending";
import { Pager } from "@/components/nav/pager";
import { SearchBox } from "@/components/nav/search-box";
import { StatusBadge } from "@/components/recordings/status-badge";
import { SummaryRequestButton } from "@/components/recordings/summary-request";
import { BlockSkeleton, ListSkeleton } from "@/components/ui/skeleton";
import { requirePageUser } from "@/lib/auth/page";
import { brainMeta, canEdit } from "@/lib/brains/labels";
import { getBrain, getBrainSummary, getBrainSummarySources, getSummaryPrefs, listBrainRecordings, type BrainDetail } from "@/lib/brains/queries";
import { getBrainGraph } from "@/lib/concepts/queries";
import { getBrainFeedback } from "@/lib/feedback/queries";
import { listGlossary } from "@/lib/glossary/queries";
import { getT } from "@/lib/i18n/server";
import { hrefWith, pageParam, queryParam } from "@/lib/paging";
import { formatDate, formatDuration } from "@/lib/recordings/format";
import { SESSION_LABEL } from "@/lib/recordings/queries";
import { isUuid } from "@/lib/api/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Brain")} — Soedirman-Talx` };
}

type SearchParams = Record<string, string | string[] | undefined>;
type Me = { id: string; databaseUrl: string };

/**
 * Halaman brain. Judul, keterangan, dan pencarian tampil lebih dulu; summary, kamus istilah, preferensi, dan daftar
 * rekaman dimuat terpisah dengan kerangka abu-abu (docs/PLAN.md bagian 32).
 */
export default async function BrainPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const t = await getT();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, databaseUrl } = await requirePageUser();
  const brain = await getBrain(databaseUrl, user.id, id);
  if (!brain) notFound();
  const query = await searchParams;
  const me = { id: user.id, databaseUrl };
  const main = brain.type === "main";
  const collective = brain.type === "collective";

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-5 py-10 sm:px-8 lg:py-12">
      <header className="flex flex-col gap-4">
        <BackNav trail={[{ label: t("Beranda"), href: "/beranda" }, { label: brain.name }]} />
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{brain.name}</h1>
          <p className="mt-2 text-muted-foreground">
            {brainMeta(brain, t)}
            {brain.topic ? t(". Topik: {v0}", { v0: brain.topic }) : ""}
          </p>
          {brain.description && <p className="mt-2 max-w-2xl leading-relaxed text-foreground/85">{brain.description}</p>}
        </div>
        {brain.role === "owner" && (
          <BrainSettings
            key={`${brain.name}|${brain.topic}|${brain.description}`}
            brainId={brain.id}
            name={brain.name}
            topic={brain.topic}
            description={brain.description}
          />
        )}
      </header>

      {brain.recordingCount > 0 && <BrainSearch brainId={brain.id} />}

      <Suspense fallback={<BlockSkeleton label={t("Memuat summary brain…")} className="min-h-40" />}>
        <BrainSummarySection brain={brain} me={me} requestedTab={typeof query.bagian === "string" ? query.bagian : undefined} />
      </Suspense>

      {main && (
        <Suspense fallback={<BlockSkeleton label={t("Memuat preferensi summary…")} />}>
          <PrefsSection brainId={brain.id} me={me} />
        </Suspense>
      )}

      {collective && (
        <MembersPanel brainId={brain.id} people={brain.people} invites={brain.invites} myRole={brain.role} meId={user.id} />
      )}

      <Suspense fallback={<BlockSkeleton label={t("Memuat kamus istilah…")} />}>
        <GlossarySection brain={brain} me={me} />
      </Suspense>

      <section aria-labelledby="isi-brain" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="isi-brain" className="text-xl font-bold text-nila-pekat">
            {t("Rekaman di brain ini")}</h2>
          {brain.recordingCount > 0 && <SearchBox label={t("Cari judul rekaman")} placeholder={t("Cari judul rekaman…")} />}
        </div>
        <Suspense fallback={<ListSkeleton rows={4} label={t("Memuat rekaman…")} />}>
          <BrainRecordingList brain={brain} me={me} params={query} />
        </Suspense>
      </section>

      {/* Main Brain tidak bisa dihapus; brain lain hanya oleh pemiliknya (docs/PLAN.md bagian 32). */}
      {brain.role === "owner" && !main && <DangerZone kind="brain" id={brain.id} name={brain.name} />}
    </main>
  );
}

async function BrainSummarySection({ brain, me, requestedTab }: { brain: BrainDetail; me: Me; requestedTab?: string }) {
  const t = await getT();
  const [summary, graph, ownFeedback, { readyCount, titles }] = await Promise.all([
    getBrainSummary(me.databaseUrl, me.id, brain.id),
    getBrainGraph(me.databaseUrl, me.id, brain.id, t("Lain-lain")),
    getBrainFeedback(me.databaseUrl, me.id, brain.id),
    getBrainSummarySources(me.databaseUrl, me.id, brain.id),
  ]);
  const sources = (summary?.recordingIds ?? []).map((rid) => ({ id: rid, title: titles.get(rid) ?? "Rekaman" }));
  return (
    <>
      <BrainSummaryPanel brainId={brain.id} summary={summary} readyCount={readyCount} canEdit={canEdit(brain.role)} />
      {summary?.layers && <BrainSummaryView layers={summary.layers} recordings={sources} graph={graph} requestedTab={requestedTab} />}
      {summary?.layers && summary.status === "done" && (
        <SummaryFeedback key={summary.updatedAt} endpoint={`/api/brains/${brain.id}/feedback`} initial={ownFeedback} />
      )}
    </>
  );
}

async function PrefsSection({ brainId, me }: { brainId: string; me: Me }) {
  const prefs = await getSummaryPrefs(me.databaseUrl, me.id, brainId);
  return prefs ? <SummaryPrefsPanel brainId={brainId} prefs={prefs} /> : null;
}

async function GlossarySection({ brain, me }: { brain: BrainDetail; me: Me }) {
  const glossary = await listGlossary(me.databaseUrl, me.id, brain.id);
  return <GlossaryPanel brainId={brain.id} terms={glossary} editable={canEdit(brain.role)} />;
}

async function BrainRecordingList({ brain, me, params }: { brain: BrainDetail; me: Me; params: SearchParams }) {
  const t = await getT();
  const query = queryParam(params.q);
  const collective = brain.type === "collective";
  const result = await listBrainRecordings(me.databaseUrl, me.id, brain.id, { query, page: pageParam(params.halaman) });

  if (result.total === 0 && !query) {
    return (
      <p className="rounded-2xl border border-dashed border-input bg-card px-6 py-8 text-muted-foreground">
        {collective && !canEdit(brain.role)
          ? t("Belum ada rekaman. Editor dan pemilik brain ini bisa memasukkan rekaman mereka.")
          : t("Belum ada rekaman. Buka sebuah rekaman, lalu centang brain ini di bagian Brain.")}
      </p>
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
          hrefOf={(page) => `${hrefWith(`/brain/${brain.id}`, params, { halaman: page })}#isi-brain`}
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
                  {collective && (rec.mine ? t(", rekamanmu") : rec.addedBy ? t(", dari {v0}", { v0: rec.addedBy }) : "")}
                </span>
              </span>
              <StatusBadge status={rec.status} className="self-start sm:self-auto" />
            </Link>
            {rec.mine && rec.status === "transcribed" && (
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
        hrefOf={(page) => `${hrefWith(`/brain/${brain.id}`, params, { halaman: page })}#isi-brain`}
      />
    </div>
  );
}
