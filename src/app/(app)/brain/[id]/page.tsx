import Link from "next/link";
import { notFound } from "next/navigation";
import { BrainSettings } from "@/components/brains/brain-settings";
import { DangerZone } from "@/components/app/danger-zone";
import { BackNav } from "@/components/nav/back-nav";
import { LinkPending } from "@/components/nav/link-pending";
import { StatusBadge } from "@/components/recordings/status-badge";
import { requirePageUser } from "@/lib/auth/page";
import { SummaryFeedback } from "@/components/feedback/summary-feedback";
import { SummaryPrefsPanel } from "@/components/brains/summary-prefs-panel";
import { getBrainFeedback } from "@/lib/feedback/queries";
import { GlossaryPanel } from "@/components/brains/glossary-panel";
import { listGlossary } from "@/lib/glossary/queries";
import { getBrainGraph } from "@/lib/concepts/queries";
import { BrainSummaryPanel } from "@/components/brains/brain-summary-panel";
import { BrainSummaryView } from "@/components/brains/brain-summary-view";
import { getBrain, getBrainSummary, getSummaryPrefs } from "@/lib/brains/queries";
import { formatDate, formatDuration } from "@/lib/recordings/format";
import { SESSION_LABEL } from "@/lib/recordings/queries";
import { isUuid } from "@/lib/recordings/server";
import { brainMeta, canEdit } from "@/lib/brains/labels";
import { MembersPanel } from "@/components/brains/members-panel";
import { BrainSearch } from "@/components/brains/brain-search";
import { getT } from "@/lib/i18n/server";


export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Brain")} — Soedirman-Talx` };
}

export default async function BrainPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, databaseUrl } = await requirePageUser();
  const [brain, summary, glossary, ownFeedback, prefs, graph] = await Promise.all([
    getBrain(databaseUrl, user.id, id),
    getBrainSummary(databaseUrl, user.id, id),
    listGlossary(databaseUrl, user.id, id),
    getBrainFeedback(databaseUrl, user.id, id),
    getSummaryPrefs(databaseUrl, user.id, id),
    getBrainGraph(databaseUrl, user.id, id),
  ]);
  if (!brain) notFound();
  const main = brain.type === "main";
  const collective = brain.type === "collective";
  const titleOf = new Map(brain.recordings.map((r) => [r.id, r.title]));
  const sources = (summary?.recordingIds ?? []).map((rid) => ({ id: rid, title: titleOf.get(rid) ?? "Rekaman" }));
  const readyCount = brain.recordings.filter((r) => r.status === "done").length;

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

      <BrainSummaryPanel brainId={brain.id} summary={summary} readyCount={readyCount} canEdit={canEdit(brain.role)} />

      {summary?.layers && <BrainSummaryView layers={summary.layers} recordings={sources} graph={graph} />}
      {summary?.layers && summary.status === "done" && (
        <SummaryFeedback key={summary.updatedAt} endpoint={`/api/brains/${brain.id}/feedback`} initial={ownFeedback} />
      )}

      {main && prefs && <SummaryPrefsPanel brainId={brain.id} prefs={prefs} />}

      {collective && (
        <MembersPanel brainId={brain.id} people={brain.people} invites={brain.invites} myRole={brain.role} meId={user.id} />
      )}

      <GlossaryPanel brainId={brain.id} terms={glossary} editable={canEdit(brain.role)} />

      <section aria-labelledby="isi-brain" className="flex flex-col gap-4">
        <h2 id="isi-brain" className="text-xl font-bold text-nila-pekat">
          {t("Rekaman di brain ini")}</h2>
        {brain.recordings.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-input bg-card px-6 py-8 text-muted-foreground">
            {collective && !canEdit(brain.role)
              ? t("Belum ada rekaman. Editor dan pemilik brain ini bisa memasukkan rekaman mereka.")
              : t("Belum ada rekaman. Buka sebuah rekaman, lalu centang brain ini di bagian Brain.")}
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {brain.recordings.map((rec) => (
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
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Main Brain tidak bisa dihapus; brain lain hanya oleh pemiliknya (docs/PLAN.md bagian 32). */}
      {brain.role === "owner" && !main && <DangerZone kind="brain" id={brain.id} name={brain.name} />}
    </main>
  );
}
