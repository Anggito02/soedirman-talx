import { getT } from "@/lib/i18n/server";
import type { RecordingContent } from "@/lib/recordings/queries";
import { speakerColor, speakerName, type SpeakerNames } from "@/lib/recordings/speakers";
import { TimeButton } from "./player";
import { ScrollToSegment } from "./scroll-to-segment";
import { SegmentText } from "./segment-text";
import { Section } from "./summary-view";

/** Transkrip lengkap, tertutup sampai diminta. `focusSeq` (dari hasil pencarian) membukanya dan menyorot bagian itu. */
export async function TranscriptSection({
  recordingId,
  segments,
  names,
  focusSeq,
  editable,
}: {
  recordingId: string;
  segments: RecordingContent["segments"];
  names: SpeakerNames;
  focusSeq: number | null;
  editable: boolean;
}) {
  const t = await getT();
  return (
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
                recordingId={recordingId}
                seq={s.seq}
                text={s.text}
                isUncertain={s.isUncertain}
                editable={editable}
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
  );
}
