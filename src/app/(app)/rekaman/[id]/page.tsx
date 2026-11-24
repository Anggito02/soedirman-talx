import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { LinkPending } from "@/components/nav/link-pending";
import { ConceptMap } from "@/components/recordings/concept-map";
import { KhususAdd } from "@/components/recordings/khusus-add";
import { KnowledgeViews } from "@/components/recordings/knowledge-views";
import { MindMapTree } from "@/components/recordings/mind-map";
import { SelfTestList, TaskTable, ThemeList } from "@/components/recordings/session-extras";
import { FollowUpHeading } from "@/components/recordings/follow-up-heading";
import { DeleteRecordingButton } from "@/components/recordings/delete-button";
import { PlayerProvider, TimeButton } from "@/components/recordings/player";
import { RecordingBrains } from "@/components/brains/recording-brains";
import { RecapPanel } from "@/components/recordings/recap-panel";
import { SpeakerPanel, type SpeakerCard } from "@/components/recordings/speaker-panel";
import { SegmentText } from "@/components/recordings/segment-text";
import { StatusBadge } from "@/components/recordings/status-badge";
import { StatusPanel } from "@/components/recordings/status-panel";
import { requirePageUser } from "@/lib/auth/page";
import { brainIdsOfRecording, listBrains } from "@/lib/brains/queries";
import { hasFormat } from "@/lib/pipeline/format";
import type { SpeakerSummary, SummaryLayers } from "@/lib/pipeline/schemas";
import { buildMindMap } from "@/lib/recordings/mindmap";
import { formatDate, formatDuration } from "@/lib/recordings/format";
import { SummaryFeedback } from "@/components/feedback/summary-feedback";
import { getRecordingFeedback } from "@/lib/feedback/queries";
import { BrainVersionPanel } from "@/components/brains/brain-version-panel";
import { getBrainVersion, getRecordingDetail, SESSION_LABEL } from "@/lib/recordings/queries";
import { isUuid } from "@/lib/recordings/server";
import { canEdit } from "@/lib/brains/labels";
import { listSuggestions } from "@/lib/connections/store";
import { ConnectionSuggestions } from "@/components/recordings/connection-suggestions";
import { ScrollToSegment } from "@/components/recordings/scroll-to-segment";
import { nameLayers, namesOf, speakerColor, speakerName, withSpeakerNames, type SpeakerNames } from "@/lib/recordings/speakers";
import { getT } from "@/lib/i18n/server";
import type { Translate } from "@/lib/i18n/locales";


export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Rekaman")} — Soedirman-Talx` };
}

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ brain?: string | string[]; segmen?: string | string[]; terhenti?: string | string[] }>;
};

function Section({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-bold text-nila-pekat">
        {title}
      </h2>
      {children}
    </section>
  );
}

const FOLLOW_UP_GROUPS = [{ jenis: "keputusan" }, { jenis: "tugas" }, { jenis: "pertanyaan" }] as const;

interface SummaryProps {
  layers: SummaryLayers;
  title: string;
  timeOf: (sumber: number[]) => number | null;
  speakerOf: (sumber: number[]) => string | null;
  /** Tombol menyusun bagian khusus, untuk pemilik rekaman lama yang belum punya (docs/PLAN.md bagian 23). */
  addKhusus?: ReactNode;
}

async function Summary({ layers, title, timeOf, speakerOf, addKhusus }: SummaryProps) {
  const t = await getT();
  const khusus = layers.khusus;
  // Rapat dengan tabel tugas: daftar "Tugas" di tindak lanjut digantikan tabel.
  const taskTable = khusus?.jenis === "meeting" && khusus.tugas.length > 0 ? khusus.tugas : null;
  const followUpGroups = FOLLOW_UP_GROUPS.filter((g) => !(taskTable && g.jenis === "tugas"));
  const followUps = layers.tindakLanjut.filter((item) => followUpGroups.some((g) => g.jenis === item.jenis));
  const mindMap = buildMindMap(layers, title, timeOf, t("Tindak lanjut"));
  const Time = ({ sumber }: { sumber: number[] }) => {
    const ms = timeOf(sumber);
    return ms === null ? null : <TimeButton ms={ms} className="mt-0.5 h-fit shrink-0" />;
  };
  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="inti" className="rounded-2xl bg-nila-latar px-6 py-6 text-white sm:px-8 sm:py-7">
        <h2 id="inti" className="text-sm font-bold text-kunyit">
          {t("Inti")}</h2>
        <p className="mt-2 max-w-3xl text-lg leading-relaxed sm:text-xl">{layers.inti}</p>
      </section>

      {layers.poinKunci.length > 0 && (
        <Section title={t("Poin kunci")} id="poin-kunci">
          <ol className="flex flex-col gap-3">
            {layers.poinKunci.map((p, i) => (
              <li key={i} className="flex gap-3 leading-relaxed">
                <Time sumber={p.sumber} />
                <span>{p.teks}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {khusus?.jenis === "interview" && (khusus.tema.length > 0 || khusus.perbedaan.length > 0) && (
        <Section title={t("Tema dan kutipan")} id="tema">
          <ThemeList khusus={khusus} timeOf={timeOf} speakerOf={speakerOf} />
        </Section>
      )}

      {addKhusus}

      {followUps.length > 0 && (
        <Section title={t("Tindak lanjut")} id="tindak-lanjut">
          <div className="grid gap-6 md:grid-cols-3">
            {followUpGroups.map((group) => {
              const items = layers.tindakLanjut.filter((t) => t.jenis === group.jenis);
              if (items.length === 0) return null;
              return (
                <div key={group.jenis} className="rounded-xl border border-border bg-card px-5 py-4">
                  <FollowUpHeading kind={group.jenis} count={items.length} />
                  <ul className="mt-3 flex flex-col gap-3">
                    {items.map((t, i) => (
                      <li key={i} className="flex gap-3 text-[15px] leading-snug">
                        <Time sumber={t.sumber} />
                        <span>{t.teks}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {taskTable && (
        <Section title={t("Pembagian tugas")} id="tugas">
          <TaskTable items={taskTable} timeOf={timeOf} />
        </Section>
      )}

      {layers.topik.length > 0 && (
        <Section title={t("Rincian per topik")} id="topik">
          <div className="flex flex-col divide-y divide-border border-y border-border">
            {layers.topik.map((t, i) => (
              <article key={i} className="grid gap-2 py-5 sm:grid-cols-[12rem_1fr] sm:gap-8">
                <h3 className="flex items-start gap-2 font-bold text-nila-pekat">
                  <Time sumber={t.sumber} />
                  <span>{t.judul}</span>
                </h3>
                <p className="leading-relaxed text-foreground/85">{t.isi}</p>
              </article>
            ))}
          </div>
        </Section>
      )}

      {khusus?.jenis === "learning" && khusus.ujiDiri.length > 0 && (
        <Section title={t("Uji pemahaman")} id="uji-pemahaman">
          <p className="-mt-2 text-sm text-muted-foreground">{t("Coba jawab dulu, lalu buka jawabannya.")}</p>
          <SelfTestList items={khusus.ujiDiri} timeOf={timeOf} />
        </Section>
      )}

      {(layers.peta.konsep.length > 0 || mindMap.branches.length > 0) && (
        <Section title={t("Peta pengetahuan")} id="peta">
          {layers.peta.konsep.length > 0 && mindMap.branches.length > 0 ? (
            <KnowledgeViews conceptMap={<ConceptMap peta={layers.peta} />} mindMap={<MindMapTree map={mindMap} />} />
          ) : layers.peta.konsep.length > 0 ? (
            <ConceptMap peta={layers.peta} />
          ) : (
            <MindMapTree map={mindMap} />
          )}
        </Section>
      )}
    </div>
  );
}

/** Kartu per orang. Label yang diberi nama sama digabung menjadi satu kartu. */
function speakerCards(
  detail: NonNullable<Awaited<ReturnType<typeof getRecordingDetail>>>,
  names: SpeakerNames,
  timeOf: (sumber: number[]) => number | null,
  t: Translate,
): SpeakerCard[] {
  const groups = new Map<string, SpeakerCard>();
  for (const info of detail.speakers) {
    const own = detail.segments.filter((s) => s.speaker === info.speaker);
    if (own.length === 0) continue;
    const key = info.name ? `nama:${info.name.toLowerCase()}` : `label:${info.speaker}`;
    const card = groups.get(key) ?? {
      speaker: info.speaker,
      speakers: [],
      name: info.name,
      label: speakerName(names, info.speaker, t),
      ranges: [],
      spokenMs: 0,
      segmentCount: 0,
      summary: null,
    };
    card.speakers.push(info.speaker);
    card.ranges.push(...own.map((s) => ({ startMs: s.startMs, endMs: s.endMs })));
    card.spokenMs += own.reduce((sum, s) => sum + (s.endMs - s.startMs), 0);
    card.segmentCount += own.length;
    if (info.summary) {
      const items = (list: SpeakerSummary["pokok"]) =>
        list.map((item) => ({ teks: withSpeakerNames(item.teks, names), ms: timeOf(item.sumber) }));
      const previous = card.summary;
      card.summary = {
        pokok: [...(previous?.pokok ?? []), ...items(info.summary.pokok)],
        kekhawatiran: [...(previous?.kekhawatiran ?? []), ...items(info.summary.kekhawatiran)],
        usulan: [...(previous?.usulan ?? []), ...items(info.summary.usulan)],
        pertanyaan: [...(previous?.pertanyaan ?? []), ...items(info.summary.pertanyaan)],
      };
    }
    groups.set(key, card);
  }
  // Yang paling banyak bicara lebih dulu.
  return [...groups.values()].sort((a, b) => b.spokenMs - a.spokenMs);
}

export default async function RekamanPage({ params, searchParams }: Props) {
  const t = await getT();
  const { id } = await params;
  const { brain: brainParam, segmen: segmenParam, terhenti } = await searchParams;
  // Dari hasil pencarian: transkrip dibuka dan bagian ini disorot.
  const focusSeq = typeof segmenParam === "string" && /^\d{1,6}$/.test(segmenParam) ? Number(segmenParam) : null;
  if (!isUuid(id)) notFound();
  const { user, databaseUrl } = await requirePageUser();
  const [detail, brainList, memberOf, ownFeedback, suggestions] = await Promise.all([
    getRecordingDetail(databaseUrl, user.id, id),
    listBrains(databaseUrl, user.id),
    brainIdsOfRecording(databaseUrl, user.id, id),
    getRecordingFeedback(databaseUrl, user.id, id),
    listSuggestions(databaseUrl, user.id, id),
  ]);
  if (!detail) notFound();
  const { recording, chunks, segments, summary, speakers, recap } = detail;
  // Pemilik rekaman mengelola semuanya; anggota Collective Brain hanya membaca versi brain bersama (Fase 3).
  const owner = recording.mine;
  // Versi summary per brain (tahap 6 per brain): hanya brain selain Main Brain yang memuat rekaman ini.
  const versionBrains = brainList.filter((b) => b.type !== "main" && memberOf.includes(b.id));
  // Anggota tidak punya versi Main Brain pemilik, jadi versi brain bersama pertama langsung dipilih.
  const selectedBrain = versionBrains.find((b) => b.id === brainParam) ?? (owner ? null : (versionBrains[0] ?? null));
  // Brain yang bisa dicentang pemilik: miliknya, Collective Brain tempat ia editor/pemilik, dan yang sudah memuatnya.
  const placeable = brainList.filter((b) => b.type === "main" || canEdit(b.role) || memberOf.includes(b.id));
  const baseReady = owner ? summary !== null : recording.status === "done";
  const version = selectedBrain ? await getBrainVersion(databaseUrl, user.id, id, selectedBrain.id) : null;
  const names = namesOf(speakers);

  const startOf = new Map(segments.map((s) => [s.seq, s.startMs]));
  const timeOf = (sumber: number[]) => {
    const times = sumber.map((seq) => startOf.get(seq)).filter((t): t is number => t !== undefined);
    return times.length ? Math.min(...times) : null;
  };
  const speakerOfSeq = new Map(segments.map((s) => [s.seq, s.speaker]));
  const speakerOf = (sumber: number[]) => {
    const speaker = sumber.map((seq) => speakerOfSeq.get(seq)).find((s): s is number => typeof s === "number");
    return speaker === undefined ? null : speakerName(names, speaker, t);
  };
  const cards = speakerCards(detail, names, timeOf, t);
  const sessionType = recording.sessionType;
  const addKhusus =
    owner && summary && !summary.layers.khusus && recording.status === "done" && hasFormat(sessionType) ? (
      <KhususAdd recordingId={recording.id} sessionType={sessionType} />
    ) : undefined;
  const summarizing = recording.status !== "done" && recording.status !== "failed";

  return (
    <>
      <PlayerProvider recordingId={recording.id} chunks={chunks} layout={recording.layout} durationMs={recording.durationMs}>
        <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-5 py-10 sm:px-8 lg:py-12">
          <header className="flex flex-col gap-4">
            <Link
              href="/beranda"
              className="tap inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-nila-pekat"
            >
              <LinkPending>{t("← Semua rekaman")}</LinkPending>
            </Link>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{recording.title}</h1>
                <p className="mt-2 text-muted-foreground">
                  {t(SESSION_LABEL[recording.sessionType])}, {formatDate(recording.recordedAt, t)}, {formatDuration(recording.durationMs, t)}.{" "}
                  {recording.source === "recorded"
                    ? t("Rekam langsung.")
                    : recording.originalFilename
                      ? t("Di-upload dari {v0}.", { v0: recording.originalFilename })
                      : t("Di-upload.")}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={recording.status} />
                {owner && <DeleteRecordingButton recordingId={recording.id} title={recording.title} />}
              </div>
            </div>
          </header>

          {owner && terhenti === "1" && (
            <p role="status" className="-mt-4 rounded-xl border border-kunyit/50 bg-accent px-4 py-3 text-sm text-accent-foreground">
              {t("Perekaman berhenti lebih awal karena mikrofon atau perekam di browser dihentikan, misalnya oleh panggilan masuk atau layar terkunci. Bagian yang sudah terekam tetap diproses.")}
            </p>
          )}

          {owner ? (
            <StatusPanel recordingId={recording.id} status={recording.status} progress={recording.progress} error={recording.error} />
          ) : (
            <p className="-mt-4 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              {t("Rekaman milik anggota lain, dibagikan lewat Collective Brain. Kamu bisa membaca dan mendengarnya; hanya pemiliknya yang bisa mengubah transkrip dan nama pembicara.")}</p>
          )}

          {owner && (
            <Section title={t("Brain")} id="brain">
              <RecordingBrains
                recordingId={recording.id}
                brains={placeable}
                memberOf={memberOf}
              />
            </Section>
          )}

          {owner && recording.status === "done" && (
            <ConnectionSuggestions recordingId={recording.id} initial={suggestions} />
          )}

          {owner && summary && recording.status === "done" && (
            <RecapPanel recordingId={recording.id} recap={recap} />
          )}

          {baseReady && (owner ? versionBrains.length > 0 : versionBrains.length > 1) && (
            <nav aria-label={t("Versi summary")} className="-mb-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">{t("Versi summary:")}</span>
              {[...(owner ? [{ id: null, name: "Main Brain" }] : []), ...versionBrains.map((b) => ({ id: b.id, name: b.name }))].map((v) => {
                const active = (selectedBrain?.id ?? null) === v.id;
                return (
                  <Link
                    key={v.id ?? "main"}
                    href={v.id ? `/rekaman/${recording.id}?brain=${v.id}` : `/rekaman/${recording.id}`}
                    aria-current={active ? "page" : undefined}
                    scroll={false}
                    className={
                      active
                        ? "rounded-full bg-nila-latar px-3 py-1 font-semibold text-white"
                        : "rounded-full border border-border px-3 py-1 font-semibold text-nila-pekat hover:bg-secondary"
                    }
                  >
                    {v.name}
                  </Link>
                );
              })}
            </nav>
          )}

          {baseReady && selectedBrain && version && (
            <>
              <BrainVersionPanel
                key={`${selectedBrain.id}|${version.job?.status ?? "none"}|${version.summary?.createdAt ?? ""}`}
                brainId={selectedBrain.id}
                brainName={selectedBrain.name}
                recordingId={recording.id}
                hasSummary={version.summary !== null}
                job={version.job}
                canEdit={canEdit(selectedBrain.role)}
                shared={selectedBrain.type === "collective"}
              />
              {version.summary && (
                <Summary layers={nameLayers(version.summary.layers, names)} title={recording.title} timeOf={timeOf} speakerOf={speakerOf} />
              )}
            </>
          )}

          {owner && summary && !selectedBrain && (
            <>
              <p className="-mb-4 text-sm text-muted-foreground">
                {t("Klik cap waktu kuning untuk mendengar bagian aslinya.")}{summary.quality && summary.quality.masalah.length > 0 &&
                  t(" Pemeriksaan otomatis mencatat {v0} hal yang mungkin kurang tepat; cocokkan dengan rekamannya.", { v0: summary.quality.masalah.length })}
              </p>
              <Summary
                layers={nameLayers(summary.layers, names)}
                title={recording.title}
                timeOf={timeOf}
                speakerOf={speakerOf}
                addKhusus={addKhusus}
              />
              <SummaryFeedback key={summary.createdAt} endpoint={`/api/recordings/${recording.id}/feedback`} initial={ownFeedback} />
            </>
          )}

          {cards.length > 0 && (
            <Section title={t("Pembicara")} id="pembicara">
              <SpeakerPanel
                recordingId={recording.id}
                cards={cards}
                summarizing={summarizing}
                splitAcrossFiles={recording.layout === "standalone" && chunks.length > 1}
                editable={owner}
              />
            </Section>
          )}

          {segments.length > 0 && (
            <Section title={t("Transkrip")} id="transkrip">
              {focusSeq !== null && <ScrollToSegment seq={focusSeq} />}
              <details open={focusSeq !== null} className="group rounded-2xl border border-border bg-card">
                <summary className="cursor-pointer list-none px-6 py-4 font-semibold text-nila-pekat [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">{t("Tampilkan transkrip lengkap ({n} bagian)", { n: segments.length })}</span>
                  <span className="hidden group-open:inline">{t("Sembunyikan transkrip")}</span>
                </summary>
                <ol className="flex flex-col gap-2.5 border-t border-border px-6 py-5">
                  {segments.map((s, i) => (
                    <li
                      key={s.seq}
                      id={`segmen-${s.seq}`}
                      className={
                        s.seq === focusSeq
                          ? "-mx-3 flex scroll-mt-24 flex-col gap-1 rounded-lg bg-accent px-3 py-2 ring-2 ring-kunyit"
                          : "flex scroll-mt-24 flex-col gap-1 [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]"
                      }
                    >
                      {s.speaker !== null && s.speaker !== segments[i - 1]?.speaker && (
                        <span
                          className="mt-3 flex items-center gap-2 text-sm font-bold first:mt-0"
                          style={{ color: speakerColor(s.speaker) }}
                        >
                          <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: speakerColor(s.speaker) }} />
                          {speakerName(names, s.speaker, t)}
                        </span>
                      )}
                      <span className="flex gap-3 text-[15px] leading-relaxed">
                      <TimeButton ms={s.startMs} className="mt-0.5 h-fit shrink-0" />
                      <SegmentText
                        key={`${s.seq}:${s.text}:${s.isUncertain}`}
                        recordingId={recording.id}
                        seq={s.seq}
                        text={s.text}
                        isUncertain={s.isUncertain}
                        editable={owner}
                      />
                      </span>
                    </li>
                  ))}
                </ol>
                {segments.some((s) => s.isUncertain) && (
                  <p className="border-t border-border px-6 py-3 text-sm text-muted-foreground">
                    {t("Teks bergaris titik mungkin salah dengar. Dengarkan bagian aslinya untuk memastikan.")}</p>
                )}
              </details>
            </Section>
          )}
        </main>
      </PlayerProvider>
    </>
  );
}
