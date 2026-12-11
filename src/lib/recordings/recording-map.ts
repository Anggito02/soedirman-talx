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
      /** Posisi hasil digeser pengguna, relatif terhadap pojok kiri atas awannya (bagian 35). */
      pos: z.object({ x: z.number(), y: z.number() }).optional(),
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

const ASCII = /^[\x20-\x7E\s]*$/;

/** Huruf kecil, tanpa tanda diakritik, tanda baca jadi spasi. Jalur cepat untuk teks ASCII (kebanyakan transkrip). */
const normalize = (text: string) =>
  ASCII.test(text)
    ? text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    : text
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
  return matches(` ${normalize(text)} `, matcher(name));
}

/** Nama konsep yang sudah dinormalkan sekali: nama lengkap dan kata utamanya (dipotong imbuhan akhirnya). */
interface Matcher {
  needle: string;
  words: string[];
}

/** Nama dan kata utama sudah diawali spasi, supaya pencarian di ribuan segmen tidak membuat string baru tiap kali. */
function matcher(name: string): Matcher {
  const normalized = normalize(name);
  const words = normalized
    .split(" ")
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
    .map((w) => ` ${w.length > 6 ? w.slice(0, -2) : w}`);
  return { needle: normalized ? ` ${normalized}` : "", words };
}

/** Teks harus sudah dinormalkan dan diapit spasi (supaya transkrip panjang dinormalkan sekali). */
function matches(hay: string, m: Matcher): boolean {
  if (!m.needle) return false;
  if (hay.includes(m.needle)) return true;
  return m.words.length > 0 && m.words.every((w) => hay.includes(w));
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
  // Biaya CPU (batas Worker paket gratis 10 ms): nama dinormalkan sekali, dan daftar segmen yang menyebut tiap nama
  // dihitung sekali, lalu dipakai ulang untuk konsep dan semua hubungannya.
  const matchers = new Map<string, Matcher>();
  const matcherOf = (name: string) => {
    let m = matchers.get(name);
    if (!m) matchers.set(name, (m = matcher(name)));
    return m;
  };
  const mentionsIn = (hay: string, name: string) => matches(hay, matcherOf(name));

  // Indeks kata: tiap segmen dipecah sekali, lalu pencarian hanya memeriksa segmen yang memuat kata-katanya, bukan
  // memindai semua segmen per konsep. Hasilnya sama dengan `matches` pada setiap segmen.
  const tokenSegments = new Map<string, number[]>();
  segments.forEach((s, i) => {
    for (const token of new Set(s.hay.split(" "))) {
      if (!token) continue;
      const list = tokenSegments.get(token);
      if (list) list.push(i);
      else tokenSegments.set(token, [i]);
    }
  });
  const sortedTokens = [...tokenSegments.keys()].sort();
  /** Segmen yang memuat kata berawalan `prefix` (sama dengan `hay.includes(" " + prefix)`). */
  const withPrefix = (prefix: string): Set<number> => {
    let lo = 0;
    let hi = sortedTokens.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sortedTokens[mid] < prefix) lo = mid + 1;
      else hi = mid;
    }
    const found = new Set<number>();
    for (let i = lo; i < sortedTokens.length && sortedTokens[i].startsWith(prefix); i++) for (const s of tokenSegments.get(sortedTokens[i])!) found.add(s);
    return found;
  };
  const indexCache = new Map<string, Set<number>>();
  /** Posisi (indeks urut) segmen yang menyebut nama itu. */
  const mentionIndexes = (name: string) => {
    let found = indexCache.get(name);
    if (!found) {
      const m = matcherOf(name);
      found = new Set<number>();
      if (m.needle) {
        // Nama lengkap: kata pertamanya harus utuh bila nama lebih dari satu kata, lalu dicocokkan apa adanya.
        const tokens = m.needle.trim().split(" ");
        const candidates = tokens.length > 1 ? (tokenSegments.get(tokens[0]) ?? []) : withPrefix(tokens[0]);
        for (const i of candidates) if (segments[i].hay.includes(m.needle)) found.add(i);
        // Semua kata utama: irisan segmen yang memuat tiap kata.
        if (m.words.length > 0) {
          let common = withPrefix(m.words[0].trim());
          for (const word of m.words.slice(1)) {
            if (common.size === 0) break;
            const segs = withPrefix(word.trim());
            common = new Set([...common].filter((i) => segs.has(i)));
          }
          for (const i of common) found.add(i);
        }
      }
      indexCache.set(name, found);
    }
    return found;
  };
  /** Segmen yang menyebut nama itu. */
  const findMentions = (name: string) => [...mentionIndexes(name)].map((i) => segments[i].seq);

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
  // Tiap konsep harus disebut utuh di satu segmen (lihat `mentionIndexes`): nama yang kata-katanya terpecah di dua
  // segmen berurutan tidak dihitung sebagai sebutan. Ini lebih ketat dari pencocokan lama, dan disengaja (release-gate
  // bagian 33).
  for (const h of input.peta?.hubungan ?? []) {
    const a = concepts.get(conceptKey(h.dari));
    const b = concepts.get(conceptKey(h.ke));
    if (!a || !b) continue;
    // Irisan daftar segmen kedua konsep: posisi i atau i + 1. Yang dicatat hanya segmen yang memang menyebut salah
    // satu konsep.
    const inA = mentionIndexes(a.nama);
    const inB = mentionIndexes(b.nama);
    const both = new Set<number>();
    const starts = new Set<number>();
    for (const i of [...inA, ...inB]) {
      starts.add(i);
      if (i > 0) starts.add(i - 1);
    }
    for (const i of starts) {
      const hasA = inA.has(i) || inA.has(i + 1);
      const hasB = inB.has(i) || inB.has(i + 1);
      if (!hasA || !hasB) continue;
      for (const j of [i, i + 1]) if (j < segments.length && (inA.has(j) || inB.has(j))) both.add(segments[j].seq);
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
