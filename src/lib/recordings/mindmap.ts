import type { Khusus, SummaryLayers } from "@/lib/pipeline/schemas";
import { conceptKey } from "./concept-layout";
import type { RecordingMap } from "./recording-map";

/**
 * Mind map dari summary, tanpa AI. Bentuk dasarnya (docs/PLAN.md bagian 23): pusat = judul rekaman, cabang = topik di
 * "Rincian per topik", ranting = kalimat penjelasan tiap topik, ditambah cabang tindak lanjut bila ada.
 *
 * Per jenis sesi (bagian 33, potongan 3), bila bagian khususnya sudah memuat bahannya:
 * - Rapat (IBIS): isu → usulan (dan pengusulnya) → alasan pro dan kontra; keputusan di bawah isunya.
 * - Interview (analisis tematik): tema → kode → kutipan.
 * - Pembelajaran (concept map Novak): topik → konsep (dari awan peta konsep) → contoh.
 * Ranting tetap kalimat utuh.
 */

export type MindMapKind =
  | "topik"
  | "tindak-lanjut"
  | "perbedaan"
  | "teks"
  | "isu"
  | "usulan"
  | "pro"
  | "kontra"
  | "keputusan"
  | "tema"
  | "kode"
  | "kutipan"
  | "konsep"
  | "contoh";

export interface MindMapNode {
  kind: MindMapKind;
  text: string;
  /** Awal bagian rekaman yang dirujuk, untuk tombol cap waktu; `null` bila tidak diketahui. */
  ms: number | null;
  /** Pengusul (usulan rapat), bila disebut. */
  by?: string;
  /** Dari suntingan pengguna (docs/PLAN.md bagian 35): catatan, warna cabang (token peta 1–8), dan penanda. */
  note?: string;
  color?: number;
  marks?: Array<"penting" | "selesai">;
  children: MindMapNode[];
}

export interface MindMap {
  center: string;
  /** Bentuk yang dipakai: `dasar`, atau jenis sesi yang bagian khususnya sudah memuat bahan mind map. */
  form: "dasar" | "rapat" | "interview" | "pembelajaran";
  branches: MindMapNode[];
}

export interface MindMapLabels {
  followUp: string;
  differences: string;
}

const MAX_LEAVES = 6;
const MAX_FOLLOW_UPS = 8;
const MAX_CONCEPTS_PER_TOPIC = 8;

/** Singkatan yang diakhiri titik tetapi bukan akhir kalimat ("Dr. Budi", "Pak. Carik"). */
const ABBREVIATIONS = ["Dr", "Prof", "Ir", "Bpk", "Pak", "Bu", "Ibu", "Sdr", "Hj", "Tn", "Ny", "Jl", "No", "St", "dll", "dsb", "dkk", "dst"];
const SENTENCE_BREAK = new RegExp(`(?<=[.!?])(?<!\\b(?:${ABBREVIATIONS.join("|")})\\.)\\s+(?=[A-ZÀ-Ý0-9"“(])`);

/**
 * Memecah paragraf menjadi kalimat: setelah titik, tanda tanya, atau seru yang diikuti huruf kapital, angka, atau
 * kutipan. Titik di dalam angka ("1.500") dan sesudah singkatan umum tidak memotong kalimat.
 */
export function sentences(text: string): string[] {
  return text
    .split(SENTENCE_BREAK)
    .map((s) => s.trim())
    .filter(Boolean);
}

type TimeOf = (sumber: number[]) => number | null;
const leaf = (kind: MindMapKind, text: string, ms: number | null): MindMapNode => ({ kind, text, ms, children: [] });

export function buildMindMap(
  layers: SummaryLayers,
  title: string,
  timeOf: TimeOf,
  labels: MindMapLabels,
  map?: RecordingMap | null,
): MindMap {
  const followUp: MindMapNode[] =
    layers.tindakLanjut.length > 0
      ? [
          {
            kind: "tindak-lanjut",
            text: labels.followUp,
            ms: null,
            children: layers.tindakLanjut.slice(0, MAX_FOLLOW_UPS).map((item) => leaf("teks", item.teks, timeOf(item.sumber))),
          },
        ]
      : [];
  const khusus = layers.khusus;

  const meeting = khusus?.jenis === "meeting" && khusus.isu && khusus.isu.length > 0 ? khusus.isu : null;
  if (meeting) return { center: title, form: "rapat", branches: [...meeting.map((i) => issueNode(i, timeOf)), ...followUp] };

  if (khusus?.jenis === "interview" && khusus.tema.some((t) => (t.kode ?? []).length > 0)) {
    const differences: MindMapNode[] =
      khusus.perbedaan.length > 0
        ? [{ kind: "perbedaan", text: labels.differences, ms: null, children: khusus.perbedaan.map((p) => leaf("teks", p.teks, timeOf(p.sumber))) }]
        : [];
    return { center: title, form: "interview", branches: [...themeNodes(khusus, timeOf), ...differences, ...followUp] };
  }

  const examples = khusus?.jenis === "learning" ? khusus.contoh : undefined;
  if (examples && map && map.concepts.length > 0) {
    return { center: title, form: "pembelajaran", branches: [...learningNodes(layers, map, examples, timeOf), ...followUp] };
  }

  const branches: MindMapNode[] = layers.topik.map((topic) => ({
    kind: "topik",
    text: topic.judul,
    ms: timeOf(topic.sumber),
    children: sentences(topic.isi)
      .slice(0, MAX_LEAVES)
      .map((text) => leaf("teks", text, null)),
  }));
  return { center: title, form: "dasar", branches: [...branches, ...followUp] };
}

type Issue = NonNullable<Extract<Khusus, { jenis: "meeting" }>["isu"]>[number];

function issueNode(issue: Issue, timeOf: TimeOf): MindMapNode {
  return {
    kind: "isu",
    text: issue.pertanyaan,
    ms: timeOf(issue.sumber),
    children: [
      ...issue.usulan.map((u) => ({
        kind: "usulan" as const,
        text: u.teks,
        ms: timeOf(u.sumber),
        ...(u.oleh ? { by: u.oleh } : {}),
        children: [...u.pro.map((p) => leaf("pro", p.teks, timeOf(p.sumber))), ...u.kontra.map((k) => leaf("kontra", k.teks, timeOf(k.sumber)))],
      })),
      ...issue.keputusan.map((k) => leaf("keputusan", k.teks, timeOf(k.sumber))),
    ],
  };
}

function themeNodes(khusus: Extract<Khusus, { jenis: "interview" }>, timeOf: TimeOf): MindMapNode[] {
  return khusus.tema.map((theme) => {
    const codes = theme.kode ?? [];
    return {
      kind: "tema",
      text: theme.judul,
      ms: timeOf(theme.kutipan.flatMap((q) => q.sumber)),
      children:
        codes.length > 0
          ? codes.map((code) => ({
              kind: "kode" as const,
              text: code.label,
              ms: timeOf(code.kutipan.flatMap((q) => q.sumber)),
              children: code.kutipan.map((q) => leaf("kutipan", q.teks, timeOf(q.sumber))),
            }))
          : theme.kutipan.map((q) => leaf("kutipan", q.teks, timeOf(q.sumber))),
    };
  });
}

type Example = NonNullable<Extract<Khusus, { jenis: "learning" }>["contoh"]>[number];

/** Topik → konsep di awan topik itu (peta konsep berawan) → contoh konsep itu. */
function learningNodes(layers: SummaryLayers, map: RecordingMap, examples: Example[], timeOf: TimeOf): MindMapNode[] {
  const exampleOf = new Map<string, Example[]>();
  for (const ex of examples) {
    const key = conceptKey(ex.konsep);
    exampleOf.set(key, [...(exampleOf.get(key) ?? []), ex]);
  }
  const placed = new Set<string>();
  const topics: MindMapNode[] = layers.topik.map((topic, i) => {
    const concepts = map.concepts
      .filter((c) => c.cloud === `t${i}`)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, MAX_CONCEPTS_PER_TOPIC);
    const children: MindMapNode[] = concepts.map((c) => {
      const key = conceptKey(c.nama);
      const own = exampleOf.get(key) ?? [];
      if (own.length > 0) placed.add(key);
      return {
        kind: "konsep",
        text: c.definisi ? `${c.nama}: ${c.definisi}` : c.nama,
        ms: timeOf(c.sumber),
        children: own.map((ex) => leaf("contoh", ex.teks, timeOf(ex.sumber))),
      };
    });
    return {
      kind: "topik",
      text: topic.judul,
      ms: timeOf(topic.sumber),
      // Topik tanpa konsep di peta tetap berisi kalimat penjelasannya.
      children: children.length > 0 ? children : sentences(topic.isi).slice(0, MAX_LEAVES).map((text) => leaf("teks", text, null)),
    };
  });

  // Contoh yang konsepnya tidak tampil di topik mana pun: ke topik dengan irisan sumber terbanyak.
  for (const ex of examples) {
    if (placed.has(conceptKey(ex.konsep))) continue;
    let best = -1;
    let bestOverlap = 0;
    layers.topik.forEach((topic, i) => {
      const overlap = ex.sumber.filter((s) => topic.sumber.includes(s)).length;
      if (overlap > bestOverlap) {
        best = i;
        bestOverlap = overlap;
      }
    });
    if (best >= 0) topics[best].children.push(leaf("contoh", `${ex.konsep}: ${ex.teks}`, timeOf(ex.sumber)));
  }
  return topics;
}
