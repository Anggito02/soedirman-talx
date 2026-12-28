import { Fragment, type ReactNode } from "react";
import { BrainVersionPanel } from "@/components/brains/brain-version-panel";
import { SummaryFeedback } from "@/components/feedback/summary-feedback";
import { ConnectionSuggestions } from "@/components/recordings/connection-suggestions";
import { KhususAdd } from "@/components/recordings/khusus-add";
import { RecapPanel } from "@/components/recordings/recap-panel";
import { ShareIconButton } from "@/components/recordings/share-dialog";
import { SpeakerTab } from "@/components/recordings/speaker-panel";
import { RecordingTabs, type TabPanel } from "@/components/recordings/recording-tabs";
import { ResummaryNotice, SummaryRequestPanel } from "@/components/recordings/summary-request";
import { summaryParts } from "@/components/recordings/summary-view";
import { TranscriptSection } from "@/components/recordings/transcript-section";
import { VersionNav } from "@/components/recordings/version-nav";
import { canEdit } from "@/lib/brains/labels";
import type { BrainItem } from "@/lib/brains/queries";
import { listSuggestions } from "@/lib/connections/store";
import { getRecordingFeedback } from "@/lib/feedback/queries";
import { getT } from "@/lib/i18n/server";
import { getMapEdit } from "@/lib/maps/edit-store";
import { hasFormat, needsKhususUpgrade } from "@/lib/pipeline/format";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { contextChanged } from "@/lib/pipeline/summary-context";
import { getBrainVersion, getRecordingContent, listExtractions, type RecordingHeader } from "@/lib/recordings/queries";
import { recordingMapFor } from "@/lib/recordings/recording-map";
import { speakerCards } from "@/lib/recordings/speaker-cards";
import { nameLayers, namesOf, speakerName, withSpeakerNames } from "@/lib/recordings/speakers";
import type { ShareOption } from "@/lib/share/options";
import { isTabOn, pickTab, type TabPrefs } from "@/lib/prefs/tabs";

/**
 * Isi halaman rekaman yang butuh transkrip lengkap: versi brain, Inti, dan tab-tab (docs/PLAN.md bagian 40).
 */
export async function RecordingBody({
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
  brainPanel,
  dangerZone,
  tabPrefs,
  requestedTab,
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
  /** Panel brain dari bagian atas halaman (tampil di bawah Inti), dan Zona Berbahaya (docs/PLAN.md bagian 40). */
  brainPanel: ReactNode;
  dangerZone: ReactNode;
  tabPrefs: TabPrefs;
  /** Tab di alamat (`?bagian=`). */
  requestedTab: string | undefined;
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
  const cards = speakerCards({ speakers, segments }, names, timeOf, t);
  const sessionType = recording.sessionType;
  const oldKhusus = summary?.layers.khusus;
  const addKhusus =
    owner && summary && recording.status === "done" && hasFormat(sessionType) && (!oldKhusus || needsKhususUpgrade(oldKhusus)) ? (
      <KhususAdd recordingId={recording.id} sessionType={sessionType} upgrade={Boolean(oldKhusus)} />
    ) : undefined;
  const versions = [...(owner ? [{ id: null, name: inMainBrain ? "Main Brain" : t("Summary dasar") }] : []), ...versionBrains.map((b) => ({ id: b.id, name: b.name }))];
  const summarizing = recording.status !== "done" && recording.status !== "failed" && recording.status !== "transcribed";

  // Versi summary yang sedang dibaca: versi brain terpilih, atau summary dasar milik pemilik.
  const shown =
    selectedBrain && version?.summary
      ? {
          summary: version.summary,
          brainId: selectedBrain.id,
          mindMap: versionEdit,
          concept: versionConcept,
          addKhusus: undefined,
          editTarget: canEdit(selectedBrain.role)
            ? {
                recordingId: recording.id,
                brainId: selectedBrain.id,
                canTakeOver: selectedBrain.type === "collective" && selectedBrain.role === "owner",
                summaryAt: version.summary.createdAt,
              }
            : null,
        }
      : owner && summary && !selectedBrain
        ? {
            summary,
            brainId: null,
            mindMap: baseEdit,
            concept: baseConcept,
            addKhusus,
            editTarget: mainBrainId ? { recordingId: recording.id, brainId: mainBrainId, canTakeOver: false, summaryAt: summary.createdAt } : null,
          }
        : null;
  // Catatan pemeriksaan mutu hanya ada di summary dasar.
  const issues = shown && !selectedBrain ? (summary?.quality?.masalah.length ?? 0) : 0;
  const parts = shown
    ? await summaryParts({
        layers: nameLayers(shown.summary.layers, names),
        title: recording.title,
        timeOf,
        speakerOf,
        addKhusus: shown.addKhusus,
        share: shareIcons(shown.brainId),
        map: mapOf(shown.summary.layers),
        mindMapEdit: editedView(shown.mindMap),
        conceptEdit: conceptView(shown.concept),
        editTarget: shown.editTarget,
        splitConcepts: true,
      })
    : null;

  // Brain, saran koneksi, lalu rekap suara tampil di bawah Inti, di luar tab (docs/PLAN.md bagian 40).
  const brainContent = [
    brainPanel,
    owner && recording.status === "done" ? <ConnectionSuggestions recordingId={recording.id} initial={suggestions} /> : null,
    owner && summary && recording.status === "done" ? <RecapPanel recordingId={recording.id} recap={recap} /> : null,
  ].filter(Boolean);

  const poinKunci = parts ? [parts.poinKunci, parts.tema, parts.addKhusus, parts.tugas, parts.topik].filter(Boolean) : [];
  const keyed = (nodes: ReactNode[]) => nodes.map((node, i) => <Fragment key={i}>{node}</Fragment>);
  const candidates: Array<TabPanel | null> = [
    poinKunci.length > 0 ? { id: "poin-kunci", content: keyed(poinKunci), jumps: true } : null,
    parts?.tindakLanjut ? { id: "tindak-lanjut", content: parts.tindakLanjut, jumps: true } : null,
    parts?.ujiPemahaman ? { id: "uji-pemahaman", content: parts.ujiPemahaman, jumps: true } : null,
    parts?.peta ? { id: "peta", content: parts.peta } : null,
    parts?.konsep ? { id: "konsep", content: parts.konsep } : null,
    cards.length > 0
      ? {
          id: "pembicara",
          content: (
            <SpeakerTab
              recordingId={recording.id}
              cards={cards}
              summarizing={summarizing}
              awaitingSummary={recording.status === "transcribed"}
              splitAcrossFiles={recording.layout === "standalone" && chunkCount > 1}
              editable={owner}
            />
          ),
        }
      : null,
    segments.length > 0
      ? {
          id: "transkrip",
          content: (
            <>
              {recording.whisperFallback && (
                <p role="note" className="rounded-lg border border-kunyit/60 bg-kunyit/10 px-4 py-3 text-sm">
                  {t("Rekaman ini ditranskripsi tanpa pemisahan pembicara, karena layanan transkripsi utama sedang tidak bisa dipakai.")}
                </p>
              )}
              <TranscriptSection recordingId={recording.id} segments={segments} names={names} focusSeq={focusSeq} editable={owner} collapsible={false} />
            </>
          ),
        }
      : null,
    dangerZone ? { id: "zona-berbahaya", content: dangerZone } : null,
  ];
  // Hasil pencarian (`?segmen=`) selalu membuka Transkrip, walaupun tab itu dimatikan di Pengaturan.
  const panels = candidates.filter(
    (p): p is TabPanel => p !== null && (isTabOn(tabPrefs, p.id) || (p.id === "transkrip" && focusSeq !== null)),
  );
  const initial = pickTab(
    panels.map((p) => p.id),
    requestedTab,
    focusSeq !== null,
  );

  return (
    <>
      {baseReady && (owner ? versionBrains.length > 0 : versionBrains.length > 1) && (
        <VersionNav recordingId={recording.id} versions={versions} selected={selectedBrain?.id ?? null} />
      )}

      {baseReady && selectedBrain && version && (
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
      )}

      {owner && !summary && !selectedBrain && recording.status === "transcribed" && <SummaryRequestPanel recordingId={recording.id} sessionType={recording.sessionType} />}

      {owner && summary && !selectedBrain && recording.status === "done" && contextChanged(summary.quality, inMainBrain) && (
        <ResummaryNotice recordingId={recording.id} inMainBrain={inMainBrain} />
      )}

      {shown && parts && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            {t("Klik cap waktu kuning untuk mendengar bagian aslinya.")}{issues > 0 &&
              t(" Pemeriksaan otomatis mencatat {v0} hal yang mungkin kurang tepat; cocokkan dengan rekamannya.", { v0: issues })}
          </p>
          {parts.inti}
        </div>
      )}

      {keyed(brainContent)}

      {initial && <RecordingTabs panels={panels} initial={initial} />}

      {shown && parts && !selectedBrain && (
        <SummaryFeedback key={shown.summary.createdAt} endpoint={`/api/recordings/${recording.id}/feedback`} initial={ownFeedback} />
      )}
    </>
  );
}
