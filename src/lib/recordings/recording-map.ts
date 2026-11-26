import { z } from "zod";
import type { Extraction, SummaryLayers } from "@/lib/pipeline/schemas";
import { pageRank, topKey } from "./concept-graph";
import { conceptKey } from "./concept-layout";

/**
 * Peta konsep rekaman (docs/PLAN.md bagian 33): disusun kode dari ekstraksi per bagian rekaman, tanpa panggilan AI.
 * Konsep dikelompokkan dalam awan per topik "Rincian per topik"; hubungan antartopik tetap ada. Fungsi murni, dipakai
 * di server; hasilnya dikirim ke browser dan disimpan di salinan link berbagi.
 */

const seqs = z.array(z.number().int().nonnegative());

export const recordingMapSchema = z.object({
  clouds: z.array(z.object({ id: z.string(), judul: z.string(), sumber: seqs })),
  concepts: z.array(
    z.object({
      key: z.string(),
      nama: z.string(),
      definisi: z.string(),
      cloud: z.string(),
      sumber: seqs,
      /** Nilai PageRank; makin besar makin penting. */
      rank: z.number(),
      /** Konsep penghubung antarkelompok (peta brain, docs/PLAN.md bagian 33 potongan 2). */
      bridge: z.boolean().optional(),
    }),
  ),
  relations: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      label: z.string(),
      sumber: seqs,
      /** Jumlah segmen yang mendukung hubungan ini. */
      weight: z.number().int().min(1),
      /** Salah satu konsep tidak tampak disebut di segmen sumbernya (digambar putus-putus). */
      weak: z.boolean(),
    }),
  ),
  /** Konsep pusat (PageRank tertinggi). */
  center: z.string().nullable(),
});
export type RecordingMap = z.infer<typeof recordingMapSchema>;
export type MapConcept = RecordingMap["concepts"][number];
export type MapRelation = RecordingMap["relations"][number];
export type MapCloud = RecordingMap["clouds"][number];

/** Awan untuk konsep yang tidak beririsan dengan topik mana pun. */
export const OTHER_CLOUD = "lain";

/** Kata yang terlalu umum untuk dipakai mencari nama konsep di transkrip. */
const STOPWORDS = new Set([
  "yang", "dan", "atau", "dengan", "untuk", "dari", "pada", "dalam", "akan", "oleh", "para", "sang", "bagi",
  "tentang", "secara", "antara", "serta", "juga", "adalah", "ialah", "sebagai", "tahun", "hari", "baru",
]);

const normalize = (text: string) =>
  text
    .toLocaleLowerCase("id")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Apakah nama konsep tampak disebut di teks: nama lengkapnya, atau semua kata utamanya (urutan bebas). Satu kata umum
 * saja ("desa" dari "Dana desa") tidak cukup. Kata panjang dipotong dua huruf terakhirnya supaya imbuhan akhir
 * ("pembangunan" / "pembangunannya") tetap cocok.
 */
export function mentions(text: string, name: string): boolean {
  return mentionsIn(` ${normalize(text)} `, name);
}

/** Seperti `mentions`, untuk teks yang sudah dinormalkan dan diapit spasi (supaya transkrip panjang dinormalkan sekali). */
function mentionsIn(hay: string, name: string): boolean {
  const needle = normalize(name);
  if (!needle) return false;
  if (hay.includes(` ${needle}`)) return true;
  const words = needle.split(" ").filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return words.length > 0 && words.every((w) => hay.includes(` ${w.length > 6 ? w.slice(0, -2) : w}`));
}

const SPEAKER_LABEL = /^pembicara \d+$/;

export interface RecordingMapInput {
  extractions: readonly Extraction[];
  topics: SummaryLayers["topik"];
  /**
   * Peta ringkas buatan AI di summary. Konsep dan hubungannya digabung dengan hasil ekstraksi; sumbernya dicari di
   * transkrip karena peta ini tidak menyimpan nomor segmen.
   */
  peta?: SummaryLayers["peta"];
  /** Segmen transkrip (teks koreksi bila ada), untuk mencari dan memeriksa sumber. */
  segments: ReadonlyArray<{ seq: number; text: string }>;
  /** Judul awan untuk konsep yang tidak ditemukan di transkrip. */
  otherTitle: string;
  /** Penggantian label pembicara dengan nama, seperti di summary. */
  rename?: (text: string) => string;
}

export function buildRecordingMap(input: RecordingMapInput): RecordingMap {
  const rename = input.rename ?? ((text: string) => text);
  const segments = [...input.segments].sort((a, b) => a.seq - b.seq).map((s) => ({ seq: s.seq, hay: ` ${normalize(s.text)} ` }));
  const hayOf = new Map(segments.map((s) => [s.seq, s.hay]));
  /** Segmen yang menyebut nama itu. */
  const findMentions = (name: string) => segments.filter((s) => mentionsIn(s.hay, name)).map((s) => s.seq);

  // Konsep bernama sama di beberapa bagian rekaman disatukan; sumbernya digabung.
  const concepts = new Map<string, { nama: string; definisi: string; sumber: Set<number> }>();
  const addConcept = (nama: string, definisi: string, sumber: Iterable<number>) => {
    const key = conceptKey(nama);
    if (!key || SPEAKER_LABEL.test(key)) return;
    const found = concepts.get(key);
    if (found) {
      for (const s of sumber) found.sumber.add(s);
      if (!found.definisi && definisi.trim()) found.definisi = definisi.trim();
    } else {
      concepts.set(key, { nama: nama.trim(), definisi: definisi.trim(), sumber: new Set(sumber) });
    }
  };
  for (const ex of input.extractions) for (const k of ex.konsep) addConcept(k.nama, k.definisi, k.sumber);
  // Konsep peta ringkas: sumber dicari di transkrip. Konsep yang sudah ada dari ekstraksi tetap memakai sumbernya.
  for (const k of input.peta?.konsep ?? []) {
    const known = concepts.get(conceptKey(k.nama));
    addConcept(k.nama, k.definisi, known && known.sumber.size > 0 ? [] : findMentions(k.nama));
  }

  const relations = new Map<string, { from: string; to: string; label: string; sumber: Set<number> }>();
  const addRelation = (dari: string, ke: string, rawLabel: string, sumber: Iterable<number>) => {
    const from = conceptKey(dari);
    const to = conceptKey(ke);
    const label = rawLabel.trim();
    if (from === to || !label || !concepts.has(from) || !concepts.has(to)) return;
    const id = `${from}|${to}|${label.toLocaleLowerCase("id")}`;
    const found = relations.get(id);
    if (found) for (const s of sumber) found.sumber.add(s);
    else relations.set(id, { from, to, label, sumber: new Set(sumber) });
  };
  for (const ex of input.extractions) for (const h of ex.hubungan) addRelation(h.dari, h.ke, h.label, h.sumber);
  // Hubungan peta ringkas: sumbernya segmen yang menyebut kedua konsep, di segmen yang sama atau dua segmen berurutan.
  for (const h of input.peta?.hubungan ?? []) {
    const a = concepts.get(conceptKey(h.dari));
    const b = concepts.get(conceptKey(h.ke));
    if (!a || !b) continue;
    const both = new Set<number>();
    const either = (hay: string) => mentionsIn(hay, a.nama) || mentionsIn(hay, b.nama);
    for (let i = 0; i < segments.length; i++) {
      const next = segments[i + 1];
      const pair = segments[i].hay + (next?.hay ?? "");
      if (!(mentionsIn(pair, a.nama) && mentionsIn(pair, b.nama))) continue;
      // Yang dicatat hanya segmen yang memang menyebut salah satu konsep.
      if (either(segments[i].hay)) both.add(segments[i].seq);
      if (next && either(next.hay)) both.add(next.seq);
    }
    addRelation(h.dari, h.ke, h.label, both);
  }

  const relationList = [...relations.values()].map((r) => {
    const sumber = [...r.sumber].sort((x, y) => x - y);
    // Teks sumber ditambah segmen sesudahnya, sama seperti saat mencari sumber hubungan peta ringkas.
    const hay = sumber.map((s) => `${hayOf.get(s) ?? ""}${hayOf.get(s + 1) ?? ""}`).join(" ");
    const weak = sumber.length === 0 || !(mentionsIn(hay, concepts.get(r.from)!.nama) && mentionsIn(hay, concepts.get(r.to)!.nama));
    return { from: r.from, to: r.to, label: rename(r.label), sumber, weight: Math.max(1, r.sumber.size), weak };
  });

  // Awan: topik dengan irisan sumber terbanyak; tanpa irisan, topik yang rentang segmennya paling dekat.
  const topics = input.topics.map((t, i) => ({
    id: `t${i}`,
    judul: t.judul,
    sumber: new Set(t.sumber),
    from: t.sumber.length ? Math.min(...t.sumber) : null,
    to: t.sumber.length ? Math.max(...t.sumber) : null,
  }));
  const cloudOf = (sumber: Set<number>): string => {
    if (sumber.size === 0) return OTHER_CLOUD;
    let best: string | null = null;
    let bestOverlap = 0;
    for (const t of topics) {
      let overlap = 0;
      for (const s of sumber) if (t.sumber.has(s)) overlap++;
      if (overlap > bestOverlap) {
        best = t.id;
        bestOverlap = overlap;
      }
    }
    if (best) return best;
    // Jarak rata-rata sumber konsep ke rentang segmen topik; seri dimenangkan topik yang lebih dulu.
    let nearest: string | null = null;
    let nearestDist = Infinity;
    for (const t of topics) {
      if (t.from === null || t.to === null) continue;
      let dist = 0;
      for (const s of sumber) dist += s < t.from ? t.from - s : s > t.to ? s - t.to : 0;
      dist /= sumber.size;
      if (dist < nearestDist) {
        nearest = t.id;
        nearestDist = dist;
      }
    }
    return nearest ?? OTHER_CLOUD;
  };

  const keys = [...concepts.keys()];
  const rank = pageRank(keys, relationList);
  // Kunci keluaran netral (k0, k1, …), bukan nama, supaya nama orang tidak tersisa di salinan link yang disamarkan.
  const idOf = new Map(keys.map((key, i) => [key, `k${i}`]));
  const center = topKey(keys, rank);
  const conceptList = keys.map((key) => {
    const c = concepts.get(key)!;
    return {
      key: idOf.get(key)!,
      nama: rename(c.nama),
      definisi: rename(c.definisi),
      cloud: cloudOf(c.sumber),
      sumber: [...c.sumber].sort((a, b) => a - b),
      rank: rank.get(key) ?? 0,
    };
  });

  const used = new Set(conceptList.map((c) => c.cloud));
  const clouds = [
    ...topics.filter((t) => used.has(t.id)).map((t) => ({ id: t.id, judul: rename(t.judul), sumber: [...t.sumber].sort((a, b) => a - b) })),
    ...(used.has(OTHER_CLOUD) ? [{ id: OTHER_CLOUD, judul: input.otherTitle, sumber: [] }] : []),
  ];

  return {
    clouds,
    concepts: conceptList,
    relations: relationList.map((r) => ({ ...r, from: idOf.get(r.from)!, to: idOf.get(r.to)! })),
    center: center === null ? null : idOf.get(center)!,
  };
}

/** Mengganti teks yang tampil di peta (nama, definisi, label, judul awan) lewat `fn`; kunci tidak diubah. */
export function mapMapText(map: RecordingMap, fn: (text: string) => string): RecordingMap {
  return {
    ...map,
    clouds: map.clouds.map((c) => ({ ...c, judul: fn(c.judul) })),
    concepts: map.concepts.map((c) => ({ ...c, nama: fn(c.nama), definisi: fn(c.definisi) })),
    relations: map.relations.map((r) => ({ ...r, label: fn(r.label) })),
  };
}

/** Peta untuk satu versi summary: awan dari "Rincian per topik" versi itu, teks transkrip untuk pemeriksaan sumber. */
export function recordingMapFor(input: {
  extractions: readonly Extraction[];
  layers: SummaryLayers;
  segments: ReadonlyArray<{ seq: number; text: string }>;
  otherTitle: string;
  rename?: (text: string) => string;
}): RecordingMap {
  return buildRecordingMap({
    extractions: input.extractions,
    topics: input.layers.topik,
    peta: input.layers.peta,
    segments: input.segments,
    otherTitle: input.otherTitle,
    rename: input.rename,
  });
}
