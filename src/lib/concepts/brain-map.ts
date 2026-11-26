import { betweenness, louvain, pageRank, topKey } from "@/lib/recordings/concept-graph";
import { OTHER_CLOUD, type RecordingMap } from "@/lib/recordings/recording-map";

/**
 * Peta konsep brain berawan (docs/PLAN.md bagian 33, potongan 2): konsep gabungan dikelompokkan lewat deteksi
 * komunitas Louvain, tanpa AI. Tiap kelompok menjadi satu awan yang diberi nama konsep terpentingnya. Konsep yang
 * menyambungkan kelompok-kelompok (betweenness tertinggi) ditandai sebagai penghubung. Bentuk hasilnya sama dengan
 * peta rekaman, jadi digambar komponen yang sama.
 */

export interface BrainConcept {
  id: string;
  name: string;
  definition: string;
  /** Jumlah rekaman yang menyebut konsep ini. */
  recordings: number;
}

export interface BrainRelation {
  from: string;
  to: string;
  label: string;
  /** Jumlah rekaman yang mendukung hubungan ini. */
  support: number;
}

/** Konsep penghubung paling banyak ditandai sebanyak ini, supaya tandanya tetap bermakna. */
const MAX_BRIDGES = 5;

export function buildBrainMap(input: { concepts: readonly BrainConcept[]; relations: readonly BrainRelation[]; otherTitle: string }): RecordingMap {
  const ids = input.concepts.map((c) => c.id);
  const known = new Set(ids);
  const relations = input.relations.filter((r) => r.from !== r.to && known.has(r.from) && known.has(r.to));
  const edges = relations.map((r) => ({ from: r.from, to: r.to, weight: Math.max(1, r.support) }));

  const rank = pageRank(ids, edges);
  const community = louvain(ids, edges);
  const between = betweenness(ids, edges);

  // Kelompok berisi satu konsep saja digabung ke awan "Lain-lain" supaya peta tidak penuh awan kecil.
  const size = new Map<number, number>();
  for (const c of community.values()) size.set(c, (size.get(c) ?? 0) + 1);
  const cloudOf = (id: string) => {
    const c = community.get(id)!;
    return (size.get(c) ?? 0) > 1 ? `c${c}` : OTHER_CLOUD;
  };

  // Penghubung: tetangganya berada di dua kelompok atau lebih (termasuk kelompoknya sendiri), diurutkan betweenness.
  const neighborClouds = new Map<string, Set<string>>(ids.map((id) => [id, new Set([cloudOf(id)])]));
  for (const r of relations) {
    neighborClouds.get(r.from)!.add(cloudOf(r.to));
    neighborClouds.get(r.to)!.add(cloudOf(r.from));
  }
  const bridges = new Set(
    ids
      .filter((id) => neighborClouds.get(id)!.size > 1 && (between.get(id) ?? 0) > 0)
      .sort((a, b) => (between.get(b) ?? 0) - (between.get(a) ?? 0))
      .slice(0, MAX_BRIDGES),
  );

  const keyOf = new Map(ids.map((id, i) => [id, `k${i}`]));
  const concepts = input.concepts.map((c) => ({
    key: keyOf.get(c.id)!,
    nama: c.name,
    definisi: c.definition,
    cloud: cloudOf(c.id),
    sumber: [] as number[],
    rank: rank.get(c.id) ?? 0,
    ...(bridges.has(c.id) ? { bridge: true } : {}),
  }));

  // Awan diurutkan dari yang paling penting (jumlah PageRank anggotanya); "Lain-lain" terakhir.
  const weight = new Map<string, number>();
  for (const c of concepts) weight.set(c.cloud, (weight.get(c.cloud) ?? 0) + c.rank);
  const cloudIds = [...weight.keys()].filter((id) => id !== OTHER_CLOUD).sort((a, b) => weight.get(b)! - weight.get(a)!);
  const titleOf = (cloud: string) => {
    const members = concepts.filter((c) => c.cloud === cloud).sort((a, b) => b.rank - a.rank);
    return members[0]?.nama ?? cloud;
  };
  const clouds = [
    ...cloudIds.map((id) => ({ id, judul: titleOf(id), sumber: [] as number[] })),
    ...(weight.has(OTHER_CLOUD) ? [{ id: OTHER_CLOUD, judul: input.otherTitle, sumber: [] as number[] }] : []),
  ];

  const center = topKey(ids, rank);
  return {
    clouds,
    concepts,
    relations: relations.map((r) => ({
      from: keyOf.get(r.from)!,
      to: keyOf.get(r.to)!,
      label: r.label,
      sumber: [],
      weight: Math.max(1, r.support),
      weak: false,
    })),
    center: center === null ? null : keyOf.get(center)!,
  };
}
