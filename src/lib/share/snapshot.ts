import { z } from "zod";
import { summarySchema, type SummaryLayers } from "@/lib/pipeline/schemas";
import { mapMapText, recordingMapSchema, type RecordingMap } from "@/lib/recordings/recording-map";
import { nameLayers, namesOf, speakerName, withSpeakerNames } from "@/lib/recordings/speakers";

/**
 * Salinan isi link berbagi (docs/PLAN.md bagian 27): summary dan peta pikiran saat link dibuat, tanpa transkrip,
 * audio, atau ringkasan per pembicara. Fungsi murni, dipakai di server.
 */

/** Batas ukuran salinan; database juga menolak di atas 256 KB (`share_links_snapshot_size`). */
export const MAX_SNAPSHOT_CHARS = 200_000;

const sessionType = z.enum(["learning", "interview", "meeting", "other"]);

export const shareSnapshotSchema = z.object({
  v: z.literal(1),
  title: z.string(),
  sessionType,
  recordedAt: z.string(),
  durationMs: z.number().nullable(),
  /** Nama Collective Brain untuk link versi brain; `null` untuk summary dasar. */
  brainName: z.string().nullable(),
  anonymized: z.boolean(),
  layers: summarySchema,
  /** Nama atau label pembicara kutipan wawancara, dengan kunci `sumber` yang digabung koma. */
  quoteSpeakers: z.record(z.string(), z.string()),
  /** Peta konsep berawan (docs/PLAN.md bagian 33); tidak ada di link yang dibuat sebelum fitur ini. */
  map: recordingMapSchema.optional(),
});
export type ShareSnapshot = z.infer<typeof shareSnapshotSchema>;

export interface SnapshotInput {
  title: string;
  sessionType: z.infer<typeof sessionType>;
  recordedAt: string;
  durationMs: number | null;
  brainName: string | null;
  layers: SummaryLayers;
  segments: ReadonlyArray<{ seq: number; speaker: number | null }>;
  speakers: ReadonlyArray<{ speaker: number; name: string | null }>;
  anonymize: boolean;
  /** Peta konsep berawan tanpa nama pembicara; nama dan penyamaran diterapkan di sini seperti pada summary. */
  map?: RecordingMap | null;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Mengganti setiap string di dalam struktur JSON (kecuali penanda `jenis`) lewat `fn`. */
function mapStrings<T>(value: T, fn: (text: string) => string, key = ""): T {
  if (typeof value === "string") return (key === "jenis" ? value : fn(value)) as T;
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn, k)])) as T;
  }
  return value;
}

/**
 * Nama yang diberikan pengguna di teks (termasuk kutipan) diganti label "Pembicara N". Nama yang hanya disebut dalam
 * percakapan dan tidak pernah diberikan sebagai nama pembicara tidak bisa dikenali, jadi tetap ada.
 */
export function anonymizer(speakers: SnapshotInput["speakers"]): (text: string) => string {
  const named = speakers
    .filter((s): s is { speaker: number; name: string } => Boolean(s.name?.trim()))
    .map((s) => ({ name: s.name.trim(), label: speakerName(new Map(), s.speaker) }))
    .sort((a, b) => b.name.length - a.name.length);
  if (named.length === 0) return (text) => text;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${named.map((n) => escapeRegExp(n.name)).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const labelOf = new Map(named.map((n) => [n.name.toLocaleLowerCase("id"), n.label]));
  return (text) => text.replace(pattern, (match) => labelOf.get(match.toLocaleLowerCase("id")) ?? match);
}

export function buildShareSnapshot(input: SnapshotInput): ShareSnapshot {
  const names = input.anonymize ? new Map<number, string>() : namesOf([...input.speakers]);
  const hide = input.anonymize ? anonymizer(input.speakers) : (text: string) => text;
  const layers = mapStrings(nameLayers(input.layers, names), hide);

  const speakerOfSeq = new Map(input.segments.map((s) => [s.seq, s.speaker]));
  const quoteSpeakers: Record<string, string> = {};
  if (layers.khusus?.jenis === "interview") {
    for (const quote of layers.khusus.tema.flatMap((t) => t.kutipan)) {
      const speaker = quote.sumber.map((seq) => speakerOfSeq.get(seq)).find((s): s is number => typeof s === "number");
      if (speaker !== undefined) quoteSpeakers[quote.sumber.join(",")] = speakerName(names, speaker);
    }
  }

  return {
    v: 1,
    title: hide(input.title),
    sessionType: input.sessionType,
    recordedAt: input.recordedAt,
    durationMs: input.durationMs,
    brainName: input.brainName,
    anonymized: input.anonymize,
    layers,
    quoteSpeakers,
    ...(input.map && input.map.concepts.length > 0 ? { map: mapMapText(input.map, (text) => hide(withSpeakerNames(text, names))) } : {}),
  };
}
