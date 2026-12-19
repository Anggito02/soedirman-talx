import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { DangerZone } from "@/components/app/danger-zone";
import { BrainVersionPanel } from "@/components/brains/brain-version-panel";
import { RecordingBrains } from "@/components/brains/recording-brains";
import { SummaryFeedback } from "@/components/feedback/summary-feedback";
import { BackNav } from "@/components/nav/back-nav";
import { ConnectionSuggestions } from "@/components/recordings/connection-suggestions";
import { KhususAdd } from "@/components/recordings/khusus-add";
import { ResummaryNotice, SummaryRequestPanel } from "@/components/recordings/summary-request";
import { contextChanged } from "@/lib/pipeline/summary-context";
import { getMapEdit } from "@/lib/maps/edit-store";
import { PlayerProvider, TimeButton } from "@/components/recordings/player";
import { RecapPanel } from "@/components/recordings/recap-panel";
import { ScrollToSegment } from "@/components/recordings/scroll-to-segment";
import { SegmentText } from "@/components/recordings/segment-text";
import { ManageLinksButton, ShareButton, ShareDialogProvider, ShareIconButton } from "@/components/recordings/share-dialog";
import { SpeakerPanel, type SpeakerCard } from "@/components/recordings/speaker-panel";
import { StatusBadge } from "@/components/recordings/status-badge";
import { StatusPanel } from "@/components/recordings/status-panel";
import { Section, Summary } from "@/components/recordings/summary-view";
import { BlockSkeleton } from "@/components/ui/skeleton";
import { requirePageUser } from "@/lib/auth/page";
import { canEdit } from "@/lib/brains/labels";
import { brainIdsOfRecording, listBrains, MAX_BRAINS_LISTED, type BrainItem } from "@/lib/brains/queries";
import { listSuggestions } from "@/lib/connections/store";
import { getRecordingFeedback } from "@/lib/feedback/queries";
import type { Translate } from "@/lib/i18n/locales";
import { getT } from "@/lib/i18n/server";
import { hasFormat, needsKhususUpgrade } from "@/lib/pipeline/format";
import type { SpeakerSummary, SummaryLayers } from "@/lib/pipeline/schemas";
import { formatDate, formatDuration } from "@/lib/recordings/format";
import { getBrainVersion, getRecordingContent, getRecordingHeader, listChunks, listExtractions, SESSION_LABEL, type RecordingContent, type RecordingHeader } from "@/lib/recordings/queries";
import { recordingMapFor } from "@/lib/recordings/recording-map";
import { isUuid } from "@/lib/recordings/server";
import { nameLayers, namesOf, speakerColor, speakerName, withSpeakerNames, type SpeakerNames } from "@/lib/recordings/speakers";
import { shareOptionsFor, type ShareOption } from "@/lib/share/options";
import { countShareLinks } from "@/lib/share/store";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Rekaman")} — Soedirman-Talx` };
}

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ brain?: string | string[]; segmen?: string | string[]; terhenti?: string | string[] }>;
};

/** Kartu per orang. Label yang diberi nama sama digabung menjadi satu kartu. */
function speakerCards(
  detail: RecordingContent,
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

/**
 * Halaman rekaman. Bagian atas (judul, status, tombol, brain) memakai kueri ringan dan tampil lebih dulu; summary,
 * pembicara, dan transkrip dimuat terpisah dengan kerangka abu-abu (docs/PLAN.md bagian 32).
 */
export default async function RekamanPage({ params, searchParams }: Props) {
  const t = await getT();
  const { id } = await params;
  const { brain: brainParam, segmen: segmenParam, terhenti } = await searchParams;
  // Dari hasil pencarian: transkrip dibuka dan bagian ini disorot.
  const focusSeq = typeof segmenParam === "string" && /^\d{1,6}$/.test(segmenParam) ? Number(segmenParam) : null;
  if (!isUuid(id)) notFound();
  const { user, databaseUrl } = await requirePageUser();
  const [recording, { items: brainList, truncated: brainsTruncated }, memberOf, chunks] = await Promise.all([
    getRecordingHeader(databaseUrl, user.id, id),
    listBrains(databaseUrl, user.id, { recordingId: id }),
    brainIdsOfRecording(databaseUrl, user.id, id),
    listChunks(databaseUrl, user.id, id),
  ]);
  if (!recording) notFound();
  // Pemilik rekaman mengelola semuanya; anggota Collective Brain hanya membaca versi brain bersama (Fase 3).
  const owner = recording.mine;
  // Versi summary per brain (tahap 6 per brain): hanya brain selain Main Brain yang memuat rekaman ini.
  const versionBrains = brainList.filter((b) => b.type !== "main" && memberOf.includes(b.id));
  // Anggota tidak punya versi Main Brain pemilik, jadi versi brain bersama pertama langsung dipilih.
  const selectedBrain = versionBrains.find((b) => b.id === brainParam) ?? (owner ? null : (versionBrains[0] ?? null));
  // Brain yang bisa dicentang pemilik: miliknya, Collective Brain tempat ia editor/pemilik, dan yang sudah memuatnya.
  const placeable = brainList.filter((b) => b.type === "main" || canEdit(b.role) || memberOf.includes(b.id));
  // Link berbagi (docs/PLAN.md bagian 27 dan 28): summary dasar oleh pemilik, versi Collective Brain oleh editor/pemiliknya.
  const shareOptions = shareOptionsFor({ owner, hasSummary: recording.hasSummary, baseLabel: t("Summary dasar"), versionBrains });
  const shareable = recording.status === "done" && shareOptions.length > 0;
  const linkCount = shareable ? await countShareLinks(databaseUrl, user.id, id) : 0;

  const page = (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-5 py-10 sm:px-8 lg:py-12">
      <header className="flex flex-col gap-4">
        <BackNav trail={[{ label: t("Beranda"), href: "/beranda" }, { label: recording.title }]} backLabel={t("Semua rekaman")} />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{recording.title}</h1>
            {/* Status berada di baris keterangan, terpisah dari tombol aksi (docs/PLAN.md bagian 32). */}
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
              <StatusBadge status={recording.status} />
              <span>
                {t(SESSION_LABEL[recording.sessionType])}, {formatDate(recording.recordedAt, t)}, {formatDuration(recording.durationMs, t)}.{" "}
                {recording.source === "recorded"
                  ? t("Rekam langsung.")
                  : recording.originalFilename
                    ? t("Di-upload dari {v0}.", { v0: recording.originalFilename })
                    : t("Di-upload.")}
              </span>
            </p>
          </div>
          {shareable && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <ManageLinksButton />
              <ShareButton />
            </div>
          )}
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
          <RecordingBrains recordingId={recording.id} brains={placeable} memberOf={memberOf} />
          {brainsTruncated && (
            <p className="mt-3 text-sm text-muted-foreground">
              {t("Hanya {n} brain terbaru yang tampil di pilihan ini. Brain lain tetap ada di Beranda.", { n: MAX_BRAINS_LISTED })}
            </p>
          )}
        </Section>
      )}

      <Suspense fallback={<BlockSkeleton label={t("Memuat summary dan transkrip…")} className="min-h-64" />}>
        <RecordingBody
          me={{ id: user.id, databaseUrl }}
          recording={recording}
          versionBrains={versionBrains}
          selectedBrain={selectedBrain}
          chunkCount={chunks.length}
          shareable={shareable}
          shareOptions={shareOptions}
          focusSeq={focusSeq}
          inMainBrain={brainList.some((b) => b.type === "main" && memberOf.includes(b.id))}
          mainBrainId={brainList.find((b) => b.type === "main")?.id ?? null}
        />
      </Suspense>

      {owner && <DangerZone kind="rekaman" id={recording.id} name={recording.title} />}
    </main>
  );

  // Modal Bagikan membungkus seluruh halaman, supaya tombol header dan ikon di summary membuka modal yang sama. Pemutar
  // di luar <main>, supaya bilahnya selebar layar.
  return (
    <PlayerProvider recordingId={recording.id} chunks={chunks} layout={recording.layout} durationMs={recording.durationMs}>
      {shareable ? (
        <ShareDialogProvider recordingId={recording.id} options={shareOptions} initialCount={linkCount}>
          {page}
        </ShareDialogProvider>
      ) : (
        page
      )}
    </PlayerProvider>
  );
}

/** Isi halaman rekaman yang butuh transkrip lengkap: saran koneksi, rekap, summary, pembicara, dan transkrip. */
async function RecordingBody({
  me,
  recording,
  versionBrains,
  selectedBrain,
  chunkCount,
  shareable,
  shareOptions,
  focusSeq,
  inMainBrain,
  mainBrainId,
}: {
  me: { id: string; databaseUrl: string };
  recording: RecordingHeader;
  versionBrains: BrainItem[];
  selectedBrain: BrainItem | null;
  chunkCount: number;
  shareable: boolean;
  shareOptions: ShareOption[];
  focusSeq: number | null;
  /** Untuk menawarkan "Susun ulang summary" bila keanggotaan Main Brain berubah (docs/PLAN.md bagian 30). */
  inMainBrain: boolean;
  /** Kunci penyimpanan summary dasar dan suntingan petanya (docs/PLAN.md bagian 30 dan 35). */
  mainBrainId: string | null;
}) {
  const t = await getT();
  const owner = recording.mine;
  const [detail, ownFeedback, suggestions, version, extractions, baseEdit, versionEdit, baseConcept, versionConcept] = await Promise.all([
    getRecordingContent(me.databaseUrl, me.id, recording.id),
    getRecordingFeedback(me.databaseUrl, me.id, recording.id),
    listSuggestions(me.databaseUrl, me.id, recording.id),
    selectedBrain ? getBrainVersion(me.databaseUrl, me.id, recording.id, selectedBrain.id) : null,
    listExtractions(me.databaseUrl, me.id, recording.id),
    // Suntingan peta per versi summary (docs/PLAN.md bagian 35), hanya untuk versi yang sedang ditampilkan.
    owner && mainBrainId && !selectedBrain ? getMapEdit(me.databaseUrl, me.id, { recordingId: recording.id, brainId: mainBrainId, kind: "mindmap" }) : null,
    selectedBrain ? getMapEdit(me.databaseUrl, me.id, { recordingId: recording.id, brainId: selectedBrain.id, kind: "mindmap" }) : null,
    owner && mainBrainId && !selectedBrain ? getMapEdit(me.databaseUrl, me.id, { recordingId: recording.id, brainId: mainBrainId, kind: "concept" }) : null,
    selectedBrain ? getMapEdit(me.databaseUrl, me.id, { recordingId: recording.id, brainId: selectedBrain.id, kind: "concept" }) : null,
  ]);
  // Hanya suntingan yang pernah disimpan; baris yang dibuat saat penyunting dibuka tanpa perubahan bukan suntingan.
  const editedView = (edit: typeof baseEdit) =>
    edit?.editedAt && edit.kind === "mindmap" ? { doc: edit.doc, by: edit.editedBy, at: edit.editedAt, sourceHash: edit.sourceHash, version: edit.version } : null;
  const conceptView = (edit: typeof baseConcept) =>
    edit?.editedAt && edit.kind === "concept" ? { doc: edit.doc, by: edit.editedBy, at: edit.editedAt, sourceHash: edit.sourceHash, version: edit.version } : null;
  const { segments, summary, speakers, recap } = detail;
  const baseReady = owner ? summary !== null : recording.status === "done";
  /** Ikon share di summary dan peta, bila versi yang sedang dibaca boleh dibagikan. */
  const shareIcons = (brainId: string | null): { inti: ReactNode; peta: ReactNode } | undefined =>
    shareable && shareOptions.some((o) => o.brainId === brainId)
      ? { inti: <ShareIconButton brainId={brainId} tone="onDark" />, peta: <ShareIconButton brainId={brainId} /> }
      : undefined;
  const names = namesOf(speakers);
  /** Peta konsep berawan untuk satu versi summary (docs/PLAN.md bagian 33). */
  const mapOf = (layers: SummaryLayers) =>
    recordingMapFor({ extractions, layers, segments, otherTitle: t("Lain-lain"), rename: (text) => withSpeakerNames(text, names) });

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
  const oldKhusus = summary?.layers.khusus;
  const addKhusus =
    owner && summary && recording.status === "done" && hasFormat(sessionType) && (!oldKhusus || needsKhususUpgrade(oldKhusus)) ? (
      <KhususAdd recordingId={recording.id} sessionType={sessionType} upgrade={Boolean(oldKhusus)} />
    ) : undefined;
  const summarizing = recording.status !== "done" && recording.status !== "failed" && recording.status !== "transcribed";

  return (
    <>
    {owner && recording.status === "done" && (
      <ConnectionSuggestions recordingId={recording.id} initial={suggestions} />
    )}

    {owner && summary && recording.status === "done" && (
      <RecapPanel recordingId={recording.id} recap={recap} />
    )}

    {baseReady && (owner ? versionBrains.length > 0 : versionBrains.length > 1) && (
      <nav aria-label={t("Versi summary")} className="-mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("Versi summary:")}</span>
        {[...(owner ? [{ id: null, name: inMainBrain ? "Main Brain" : t("Summary dasar") }] : []), ...versionBrains.map((b) => ({ id: b.id, name: b.name }))].map((v) => {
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
          <Summary
            layers={nameLayers(version.summary.layers, names)}
            title={recording.title}
            timeOf={timeOf}
            speakerOf={speakerOf}
            share={shareIcons(selectedBrain.id)}
            map={mapOf(version.summary.layers)}
            mindMapEdit={editedView(versionEdit)}
            conceptEdit={conceptView(versionConcept)}
            editTarget={
              canEdit(selectedBrain.role)
                ? {
                    recordingId: recording.id,
                    brainId: selectedBrain.id,
                    canTakeOver: selectedBrain.type === "collective" && selectedBrain.role === "owner",
                    summaryAt: version.summary.createdAt,
                  }
                : null
            }
          />
        )}
      </>
    )}

    {owner && !summary && !selectedBrain && recording.status === "transcribed" && <SummaryRequestPanel recordingId={recording.id} sessionType={recording.sessionType} />}

    {owner && summary && !selectedBrain && (
      <>
        {recording.status === "done" && contextChanged(summary.quality, inMainBrain) && (
          <ResummaryNotice recordingId={recording.id} inMainBrain={inMainBrain} />
        )}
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
          share={shareIcons(null)}
          map={mapOf(summary.layers)}
          mindMapEdit={editedView(baseEdit)}
          conceptEdit={conceptView(baseConcept)}
          editTarget={mainBrainId ? { recordingId: recording.id, brainId: mainBrainId, canTakeOver: false, summaryAt: summary.createdAt } : null}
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
          awaitingSummary={recording.status === "transcribed"}
          splitAcrossFiles={recording.layout === "standalone" && chunkCount > 1}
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
    </>
  );
}
