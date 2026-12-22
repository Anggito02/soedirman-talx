import type { ReactNode } from "react";
import { ConceptMap } from "@/components/recordings/concept-map";
import { ConceptList } from "@/components/recordings/concept-list";
import { FollowUpHeading } from "@/components/recordings/follow-up-heading";
import { KnowledgeMap } from "@/components/recordings/knowledge-map";
import { KnowledgeViews } from "@/components/recordings/knowledge-views";
import { MindMapTree } from "@/components/recordings/mind-map";
import { TimeButton } from "@/components/recordings/player";
import { SelfTestList, TaskTable, ThemeList } from "@/components/recordings/session-extras";
import { getT } from "@/lib/i18n/server";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { buildMindMap } from "@/lib/recordings/mindmap";
import type { ConceptDoc, MindMapDoc } from "@/lib/maps/edit-doc";
import { docToRecordingMap, recordingMapToDoc } from "@/lib/maps/concept-doc";
import { ConceptMapEditor } from "@/components/recordings/concept-map-editor";
import { AiVersionNotice } from "@/components/recordings/ai-version-notice";
import { formatDateTime } from "@/lib/recordings/format";
import { docToMindMap, mindMapToDoc, sourceHashOf } from "@/lib/maps/mindmap-doc";
import { MindMapEditor } from "@/components/recordings/mind-map-editor";
import { sealAiHash } from "@/lib/maps/ai-seal";
import { aiSealKey } from "@/lib/maps/ai-seal-key";
import type { MapKind } from "@/lib/maps/edit-doc";
import type { RecordingMap } from "@/lib/recordings/recording-map";

/**
 * Summary berlapis sebuah rekaman: di halaman rekaman dan di halaman link berbagi publik (docs/PLAN.md bagian 27).
 * Cap waktu hanya tampil bila `timeOf` mengenali sumbernya; di halaman publik selalu `null`, jadi tanpa pemutar.
 */

export function Section({ title, children, id, action }: { title: string; children: ReactNode; id: string; action?: ReactNode }) {
  const heading = (
    <h2 id={id} className="text-xl font-bold text-nila-pekat">
      {title}
    </h2>
  );
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      {action ? (
        <div className="-my-2 flex items-center justify-between gap-3">
          {heading}
          {action}
        </div>
      ) : (
        heading
      )}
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
  /** Ikon share di judul summary (Inti) dan peta pengetahuan (docs/PLAN.md bagian 28); tidak ada di halaman publik. */
  share?: { inti: ReactNode; peta: ReactNode };
  /**
   * Peta konsep berawan dari ekstraksi (docs/PLAN.md bagian 33). Bila kosong (mis. link berbagi lama), peta ringkas
   * `layers.peta` yang dipakai.
   */
  map?: RecordingMap | null;
  /** Mind map hasil suntingan manusia (docs/PLAN.md bagian 35); bila ada, ini yang ditampilkan. */
  mindMapEdit?: { doc: MindMapDoc; by: string | null; at: string | null; sourceHash?: string | null; version?: number } | null;
  /** Peta konsep hasil suntingan manusia (bagian 35); hanya berlaku bila peta berawan AI ada. */
  conceptEdit?: { doc: ConceptDoc; by: string | null; at: string | null; sourceHash?: string | null; version?: number } | null;
  /** Versi summary yang boleh disunting pembaca ini; tanpa nilai, tombol "Sunting" tidak tampil. */
  /** `summaryAt`: `created_at` summary ini (ISO), ikut disegel supaya segel versi AI kedaluwarsa saat summary disusun ulang. */
  editTarget?: { recordingId: string; brainId: string; canTakeOver: boolean; summaryAt: string } | null;
}

/** Potongan summary; `null` bila bagian itu kosong. Halaman rekaman menaruhnya di tab (docs/PLAN.md bagian 40). */
export interface SummaryParts {
  inti: ReactNode;
  poinKunci: ReactNode;
  tema: ReactNode;
  addKhusus: ReactNode;
  tindakLanjut: ReactNode;
  tugas: ReactNode;
  topik: ReactNode;
  ujiPemahaman: ReactNode;
  peta: ReactNode;
  /** Daftar konsep terpisah dari peta; hanya bila `splitConcepts`. */
  konsep: ReactNode;
}

/** Summary bertumpuk, untuk link berbagi publik. */
export async function Summary(props: SummaryProps) {
  const p = await summaryParts(props);
  return (
    <div className="flex flex-col gap-12">
      {p.inti}
      {p.poinKunci}
      {p.tema}
      {p.addKhusus}
      {p.tindakLanjut}
      {p.tugas}
      {p.topik}
      {p.ujiPemahaman}
      {p.peta}
    </div>
  );
}

export async function summaryParts({
  layers,
  title,
  timeOf,
  speakerOf,
  addKhusus,
  share,
  map,
  mindMapEdit,
  conceptEdit,
  editTarget,
  splitConcepts = false,
}: SummaryProps & { splitConcepts?: boolean }): Promise<SummaryParts> {
  const t = await getT();
  const showList = !splitConcepts;
  const khusus = layers.khusus;
  // Rapat dengan tabel tugas: daftar "Tugas" di tindak lanjut digantikan tabel.
  const taskTable = khusus?.jenis === "meeting" && khusus.tugas.length > 0 ? khusus.tugas : null;
  const followUpGroups = FOLLOW_UP_GROUPS.filter((g) => !(taskTable && g.jenis === "tugas"));
  const followUps = layers.tindakLanjut.filter((item) => followUpGroups.some((g) => g.jenis === item.jenis));
  const rich = map && map.concepts.length > 0 ? map : null;
  const aiMindMap = buildMindMap(layers, title, timeOf, { followUp: t("Tindak lanjut"), differences: t("Perbedaan pendapat") }, rich);
  const mindMap = mindMapEdit ? docToMindMap(mindMapEdit.doc) : aiMindMap;
  // Dokumen dan sidik versi AI saat ini: isi awal penyunting, dan pembanding untuk tanda "Ada versi AI baru" (bagian 35).
  const aiDoc = mindMapToDoc(aiMindMap);
  const aiHash = editTarget || mindMapEdit?.sourceHash ? await sourceHashOf(aiDoc) : null;
  // Segel versi AI: bukti bagi server bahwa dokumen yang disimpan sama dengan versi AI ini (bagian 38).
  const sealKey = editTarget ? await aiSealKey() : null;
  const sealOf = async (kind: MapKind, hash: string | null) =>
    sealKey && editTarget && hash ? sealAiHash(sealKey, { recordingId: editTarget.recordingId, brainId: editTarget.brainId, kind, summaryAt: editTarget.summaryAt }, hash) : null;
  const aiSeal = await sealOf("mindmap", aiHash);
  const mindMapAction =
    editTarget && aiHash ? (
      <MindMapEditor
        recordingId={editTarget.recordingId}
        brainId={editTarget.brainId}
        aiDoc={aiDoc}
        sourceHash={aiHash}
        aiSeal={aiSeal}
        canTakeOver={editTarget.canTakeOver}
      />
    ) : undefined;
  const editedMindMap = (
    <MindMapTree map={mindMap} edited={mindMapEdit ? { by: mindMapEdit.by, at: mindMapEdit.at } : null} action={mindMapAction} />
  );
  const mindMapView =
    mindMapEdit?.sourceHash && aiHash && mindMapEdit.sourceHash !== aiHash ? (
      <AiVersionNotice
        edited={editedMindMap}
        ai={<MindMapTree map={aiMindMap} />}
        replace={
          editTarget && mindMapEdit.version
            ? { recordingId: editTarget.recordingId, brainId: editTarget.brainId, kind: "mindmap", aiDoc, sourceHash: aiHash, aiSeal, version: mindMapEdit.version }
            : null
        }
      />
    ) : (
      editedMindMap
    );
  const hasConcepts = rich !== null || layers.peta.konsep.length > 0;
  // Peta konsep suntingan menggantikan peta AI; sumber dan bobot konsep asal AI diambil lagi dari peta AI.
  const shownConcepts = rich && conceptEdit ? docToRecordingMap(conceptEdit.doc, rich) : rich;
  const conceptAiDoc = rich ? recordingMapToDoc(rich) : null;
  const conceptAiHash = conceptAiDoc && (editTarget || conceptEdit?.sourceHash) ? await sourceHashOf(conceptAiDoc) : null;
  const conceptAiSeal = await sealOf("concept", conceptAiHash);
  const editedNote = (edit: { by: string | null; at: string | null }) =>
    !edit.at
      ? t("Disunting manusia.")
      : edit.by
        ? t("Disunting {nama}, {waktu}.", { nama: edit.by, waktu: formatDateTime(edit.at, t) })
        : t("Disunting manusia, {waktu}.", { waktu: formatDateTime(edit.at, t) });
  const conceptAction =
    editTarget && conceptAiDoc && conceptAiHash && rich ? (
      <ConceptMapEditor
        recordingId={editTarget.recordingId}
        brainId={editTarget.brainId}
        aiDoc={conceptAiDoc}
        aiMap={rich}
        sourceHash={conceptAiHash}
        aiSeal={conceptAiSeal}
        canTakeOver={editTarget.canTakeOver}
      />
    ) : undefined;
  const editedConcepts = shownConcepts ? (
    <KnowledgeMap map={shownConcepts} note={conceptEdit ? editedNote(conceptEdit) : undefined} action={conceptAction} showList={showList} />
  ) : (
    <ConceptMap peta={layers.peta} />
  );
  const conceptMap =
    rich && conceptAiDoc && conceptEdit?.sourceHash && conceptAiHash && conceptEdit.sourceHash !== conceptAiHash ? (
      <AiVersionNotice
        edited={editedConcepts}
        ai={<KnowledgeMap map={rich} showList={showList} />}
        replace={
          editTarget && conceptEdit.version
            ? { recordingId: editTarget.recordingId, brainId: editTarget.brainId, kind: "concept", aiDoc: conceptAiDoc, sourceHash: conceptAiHash, aiSeal: conceptAiSeal, version: conceptEdit.version }
            : null
        }
      />
    ) : (
      editedConcepts
    );
  const Time = ({ sumber }: { sumber: number[] }) => {
    const ms = timeOf(sumber);
    return ms === null ? null : <TimeButton ms={ms} className="mt-0.5 h-fit shrink-0" />;
  };
  return {
    inti: (
      <section aria-labelledby="inti" className="rounded-2xl bg-nila-latar px-6 py-6 text-white sm:px-8 sm:py-7">
        <div className="flex items-center justify-between gap-3">
          <h2 id="inti" className="text-sm font-bold text-kunyit">
            {t("Inti")}</h2>
          {share && <div className="-my-2 -mr-2">{share.inti}</div>}
        </div>
        <p className="mt-2 max-w-3xl text-lg leading-relaxed sm:text-xl">{layers.inti}</p>
      </section>
    ),
    poinKunci: (layers.poinKunci.length > 0 && (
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
      )) || null,
    tema: (khusus?.jenis === "interview" && (khusus.tema.length > 0 || khusus.perbedaan.length > 0) && (
        <Section title={t("Tema dan kutipan")} id="tema">
          <ThemeList khusus={khusus} timeOf={timeOf} speakerOf={speakerOf} />
        </Section>
      )) || null,
    addKhusus: (addKhusus) || null,
    tindakLanjut: (followUps.length > 0 && (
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
      )) || null,
    tugas: (taskTable && (
        <Section title={t("Pembagian tugas")} id="tugas">
          <TaskTable items={taskTable} timeOf={timeOf} />
        </Section>
      )) || null,
    topik: (layers.topik.length > 0 && (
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
      )) || null,
    ujiPemahaman: (khusus?.jenis === "learning" && khusus.ujiDiri.length > 0 && (
        <Section title={t("Uji pemahaman")} id="uji-pemahaman">
          <p className="-mt-2 text-sm text-muted-foreground">{t("Coba jawab dulu, lalu buka jawabannya.")}</p>
          <SelfTestList items={khusus.ujiDiri} timeOf={timeOf} />
        </Section>
      )) || null,
    peta: ((hasConcepts || mindMap.branches.length > 0) && (
        <Section title={t("Peta pengetahuan")} id="peta" action={share?.peta}>
          {hasConcepts && mindMap.branches.length > 0 ? (
            <KnowledgeViews conceptMap={conceptMap} mindMap={mindMapView} />
          ) : hasConcepts ? (
            conceptMap
          ) : (
            mindMapView
          )}
        </Section>
      )) || null,
    konsep: splitConcepts && hasConcepts ? <ConceptList map={shownConcepts} peta={layers.peta} timeOf={timeOf} /> : null,
  };
}
