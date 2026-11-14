import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/app/app-header";
import { LinkPending } from "@/components/nav/link-pending";
import { ConceptMap } from "@/components/recordings/concept-map";
import { DeleteRecordingButton } from "@/components/recordings/delete-button";
import { PlayerProvider, TimeButton } from "@/components/recordings/player";
import { StatusBadge } from "@/components/recordings/status-badge";
import { StatusPanel } from "@/components/recordings/status-panel";
import { requirePageUser } from "@/lib/auth/page";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { formatDate, formatDuration } from "@/lib/recordings/format";
import { getRecordingDetail, SESSION_LABEL } from "@/lib/recordings/queries";
import { isUuid } from "@/lib/recordings/server";

export const metadata = { title: "Rekaman — Soedirman-Talx" };

type Props = { params: Promise<{ id: string }> };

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

const FOLLOW_UP_GROUPS = [
  { jenis: "keputusan", label: "Keputusan" },
  { jenis: "tugas", label: "Tugas" },
  { jenis: "pertanyaan", label: "Belum terjawab" },
] as const;

function Summary({ layers, timeOf }: { layers: SummaryLayers; timeOf: (sumber: number[]) => number | null }) {
  const Time = ({ sumber }: { sumber: number[] }) => {
    const ms = timeOf(sumber);
    return ms === null ? null : <TimeButton ms={ms} className="mt-0.5 h-fit shrink-0" />;
  };
  return (
    <div className="flex flex-col gap-12">
      <section aria-label="Inti" className="rounded-2xl bg-nila px-6 py-6 text-white sm:px-8 sm:py-7">
        <p className="max-w-3xl text-lg leading-relaxed sm:text-xl">{layers.inti}</p>
      </section>

      {layers.poinKunci.length > 0 && (
        <Section title="Poin kunci" id="poin-kunci">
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

      {layers.tindakLanjut.length > 0 && (
        <Section title="Tindak lanjut" id="tindak-lanjut">
          <div className="grid gap-6 md:grid-cols-3">
            {FOLLOW_UP_GROUPS.map((group) => {
              const items = layers.tindakLanjut.filter((t) => t.jenis === group.jenis);
              if (items.length === 0) return null;
              return (
                <div key={group.jenis} className="rounded-xl border border-border bg-card px-5 py-4">
                  <h3 className="text-sm font-bold text-muted-foreground">{group.label}</h3>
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

      {layers.topik.length > 0 && (
        <Section title="Rincian per topik" id="topik">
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

      {layers.peta.konsep.length > 0 && (
        <Section title="Peta pengetahuan" id="peta">
          <ConceptMap peta={layers.peta} />
        </Section>
      )}
    </div>
  );
}

export default async function RekamanPage({ params }: Props) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, databaseUrl } = await requirePageUser();
  const detail = await getRecordingDetail(databaseUrl, user.id, id);
  if (!detail) notFound();
  const { recording, chunks, segments, summary } = detail;

  const startOf = new Map(segments.map((s) => [s.seq, s.startMs]));
  const timeOf = (sumber: number[]) => {
    const times = sumber.map((seq) => startOf.get(seq)).filter((t): t is number => t !== undefined);
    return times.length ? Math.min(...times) : null;
  };

  return (
    <div className="min-h-screen">
      <AppHeader name={user.name} email={user.email} />
      <PlayerProvider recordingId={recording.id} chunks={chunks} durationMs={recording.durationMs}>
        <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-5 py-10 sm:px-8 lg:py-12">
          <header className="flex flex-col gap-4">
            <Link
              href="/beranda"
              className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-nila-pekat"
            >
              <LinkPending>← Semua rekaman</LinkPending>
            </Link>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-3xl font-extrabold tracking-[-0.025em] text-nila-pekat sm:text-4xl">{recording.title}</h1>
                <p className="mt-2 text-muted-foreground">
                  {SESSION_LABEL[recording.sessionType]}, {formatDate(recording.recordedAt)}, {formatDuration(recording.durationMs)}.{" "}
                  {recording.source === "recorded"
                    ? "Rekam langsung."
                    : recording.originalFilename
                      ? `Diunggah dari ${recording.originalFilename}.`
                      : "Diunggah."}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={recording.status} />
                <DeleteRecordingButton recordingId={recording.id} title={recording.title} />
              </div>
            </div>
          </header>

          <StatusPanel recordingId={recording.id} status={recording.status} progress={recording.progress} error={recording.error} />

          {summary && (
            <>
              <p className="-mb-4 text-sm text-muted-foreground">
                Klik cap waktu kuning untuk mendengar bagian aslinya.
                {summary.quality && summary.quality.masalah.length > 0 &&
                  ` Pemeriksaan otomatis mencatat ${summary.quality.masalah.length} hal yang mungkin kurang tepat; cocokkan dengan rekamannya.`}
              </p>
              <Summary layers={summary.layers} timeOf={timeOf} />
            </>
          )}

          {segments.length > 0 && (
            <Section title="Transkrip" id="transkrip">
              <details className="group rounded-2xl border border-border bg-card">
                <summary className="cursor-pointer list-none px-6 py-4 font-semibold text-nila-pekat [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">Tampilkan transkrip lengkap ({segments.length} bagian)</span>
                  <span className="hidden group-open:inline">Sembunyikan transkrip</span>
                </summary>
                <ol className="flex flex-col gap-2.5 border-t border-border px-6 py-5">
                  {segments.map((s) => (
                    <li key={s.seq} className="flex gap-3 text-[15px] leading-relaxed">
                      <TimeButton ms={s.startMs} className="mt-0.5 h-fit shrink-0" />
                      <span
                        className={s.isUncertain ? "underline decoration-kunyit decoration-dotted decoration-2 underline-offset-4" : undefined}
                        title={s.isUncertain ? "Bagian ini mungkin salah dengar" : undefined}
                      >
                        {s.text}
                      </span>
                    </li>
                  ))}
                </ol>
                {segments.some((s) => s.isUncertain) && (
                  <p className="border-t border-border px-6 py-3 text-sm text-muted-foreground">
                    Teks bergaris titik mungkin salah dengar. Dengarkan bagian aslinya untuk memastikan.
                  </p>
                )}
              </details>
            </Section>
          )}
        </main>
      </PlayerProvider>
    </div>
  );
}
