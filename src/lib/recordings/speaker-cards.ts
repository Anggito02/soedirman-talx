import type { SpeakerCard } from "@/components/recordings/speaker-panel";
import type { Translate } from "@/lib/i18n/locales";
import type { SpeakerSummary } from "@/lib/pipeline/schemas";
import type { RecordingContent } from "./queries";
import { speakerName, withSpeakerNames, type SpeakerNames } from "./speakers";

/** Kartu per orang. Label yang diberi nama sama digabung menjadi satu kartu. */
export function speakerCards(
  { speakers, segments }: Pick<RecordingContent, "speakers" | "segments">,
  names: SpeakerNames,
  timeOf: (sumber: number[]) => number | null,
  t: Translate,
): SpeakerCard[] {
  const groups = new Map<string, SpeakerCard>();
  for (const info of speakers) {
    const own = segments.filter((s) => s.speaker === info.speaker);
    if (own.length === 0) continue;
    const key = info.name ? `nama:${info.name.toLowerCase()}` : `label:${info.speaker}`;
    const card = groups.get(key) ?? {
      speaker: info.speaker,
      speakers: [],
      name: info.name,
      suggestedName: null,
      label: speakerName(names, info.speaker, t),
      ranges: [],
      spokenMs: 0,
      segmentCount: 0,
      summary: null,
    };
    card.speakers.push(info.speaker);
    // Usulan nama dari perkenalan diri (docs/PLAN.md bagian 43), hanya bila pengguna belum memberi nama.
    if (!info.name && !card.suggestedName && info.summary?.nama) card.suggestedName = info.summary.nama;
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
