import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DangerZone } from "@/components/app/danger-zone";
import { RecordingBrains } from "@/components/brains/recording-brains";
import { BackNav } from "@/components/nav/back-nav";
import { PlayerProvider } from "@/components/recordings/player";
import { ManageLinksButton, ShareButton, ShareDialogProvider } from "@/components/recordings/share-dialog";
import { StatusBadge } from "@/components/recordings/status-badge";
import { StatusPanel } from "@/components/recordings/status-panel";
import { Section } from "@/components/recordings/summary-view";
import { BlockSkeleton } from "@/components/ui/skeleton";
import { isUuid } from "@/lib/api/server";
import { requirePageUser } from "@/lib/auth/page";
import { canEdit } from "@/lib/brains/labels";
import { brainIdsOfRecording, listBrains, MAX_BRAINS_LISTED } from "@/lib/brains/queries";
import { getT } from "@/lib/i18n/server";
import { formatDate, formatDuration } from "@/lib/recordings/format";
import { getRecordingHeader, listChunks, SESSION_LABEL } from "@/lib/recordings/queries";
import { shareOptionsFor } from "@/lib/share/options";
import { countShareLinks } from "@/lib/share/store";
import { readRecordingTabs } from "@/lib/prefs/tabs-store";
import { RecordingBody } from "./recording-body";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Rekaman")} — Soedirman-Talx` };
}

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ brain?: string | string[]; segmen?: string | string[]; terhenti?: string | string[]; bagian?: string | string[] }>;
};

/**
 * Halaman rekaman. Bagian atas (judul, status, tombol) memakai kueri ringan dan tampil lebih dulu; summary dan tab-tabnya
 * dimuat terpisah dengan kerangka abu-abu (docs/PLAN.md bagian 32 dan 40).
 */
export default async function RekamanPage({ params, searchParams }: Props) {
  const t = await getT();
  const { id } = await params;
  const { brain: brainParam, segmen: segmenParam, terhenti, bagian } = await searchParams;
  // Dari hasil pencarian: transkrip dibuka dan bagian ini disorot.
  const focusSeq = typeof segmenParam === "string" && /^\d{1,6}$/.test(segmenParam) ? Number(segmenParam) : null;
  if (!isUuid(id)) notFound();
  const { user, databaseUrl } = await requirePageUser();
  const [recording, { items: brainList, truncated: brainsTruncated }, memberOf, chunks, tabPrefs] = await Promise.all([
    getRecordingHeader(databaseUrl, user.id, id),
    listBrains(databaseUrl, user.id, { recordingId: id }),
    brainIdsOfRecording(databaseUrl, user.id, id),
    listChunks(databaseUrl, user.id, id),
    readRecordingTabs(databaseUrl, user.id),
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
  const brainPanel = owner ? (
    <Section title={t("Brain")} id="brain">
      <RecordingBrains recordingId={recording.id} brains={placeable} memberOf={memberOf} />
      {brainsTruncated && (
        <p className="mt-3 text-sm text-muted-foreground">
          {t("Hanya {n} brain terbaru yang tampil di pilihan ini. Brain lain tetap ada di Beranda.", { n: MAX_BRAINS_LISTED })}
        </p>
      )}
    </Section>
  ) : null;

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
                {recording.clientName
                  ? t("Direkam lewat {aplikasi}.", { aplikasi: recording.clientName })
                  : recording.source === "recorded"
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
          brainPanel={brainPanel}
          dangerZone={owner ? <DangerZone kind="rekaman" id={recording.id} name={recording.title} /> : null}
          tabPrefs={tabPrefs}
          requestedTab={typeof bagian === "string" ? bagian : undefined}
        />
      </Suspense>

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
