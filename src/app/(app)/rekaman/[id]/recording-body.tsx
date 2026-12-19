import type { ReactNode } from "react";
import { BrainVersionPanel } from "@/components/brains/brain-version-panel";
import { SummaryFeedback } from "@/components/feedback/summary-feedback";
import { ConnectionSuggestions } from "@/components/recordings/connection-suggestions";
import { KhususAdd } from "@/components/recordings/khusus-add";
import { RecapPanel } from "@/components/recordings/recap-panel";
import { ShareIconButton } from "@/components/recordings/share-dialog";
import { SpeakerPanel } from "@/components/recordings/speaker-panel";
import { ResummaryNotice, SummaryRequestPanel } from "@/components/recordings/summary-request";
import { Section, Summary } from "@/components/recordings/summary-view";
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

/** Isi halaman rekaman yang butuh transkrip lengkap: saran koneksi, rekap, summary, pembicara, dan transkrip. */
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
  const cards = speakerCards({ speakers, segments }, names, timeOf, t);
  const sessionType = recording.sessionType;
  const oldKhusus = summary?.layers.khusus;
  const addKhusus =
    owner && summary && recording.status === "done" && hasFormat(sessionType) && (!oldKhusus || needsKhususUpgrade(oldKhusus)) ? (
      <KhususAdd recordingId={recording.id} sessionType={sessionType} upgrade={Boolean(oldKhusus)} />
    ) : undefined;
  const versions = [...(owner ? [{ id: null, name: inMainBrain ? "Main Brain" : t("Summary dasar") }] : []), ...versionBrains.map((b) => ({ id: b.id, name: b.name }))];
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
        <VersionNav recordingId={recording.id} versions={versions} selected={selectedBrain?.id ?? null} />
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
        <TranscriptSection recordingId={recording.id} segments={segments} names={names} focusSeq={focusSeq} editable={owner} />
      )}
    </>
  );
}
