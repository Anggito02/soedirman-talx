import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { pageRank, topKey } from "@/lib/recordings/concept-graph";
import { conceptKey } from "@/lib/recordings/concept-layout";
import { mentions } from "@/lib/recordings/recording-map";

/**
 * Skor struktur peta konsep gaya Novak & Gowin (docs/PLAN.md bagian 33, potongan 4), dihitung tanpa AI:
 * - proposisi sah: hubungan antar dua konsep yang ada di peta (1 poin);
 * - tingkat hierarki: kedalaman pohon dari konsep pusat (5 poin per tingkat);
 * - cabang: konsep yang punya dua anak atau lebih di pohon itu (1 poin);
 * - garis silang: hubungan di luar pohon, yang menyambungkan cabang berbeda (10 poin).
 * Contoh (bagian rubrik asli) tidak dihitung karena peta summary tidak memuatnya.
 *
 * Skor hitungan ini hanya pelengkap penilaian manusia: daftar datar bisa mendapat skor yang sama dengan peta kaya.
 * `ditemukan` mengukur keluhan "konsep terlalu umum": bagian konsep yang namanya benar-benar disebut di transkrip.
 */

export interface NovakScore {
  konsep: number;
  proposisi: number;
  tingkat: number;
  cabang: number;
  garisSilang: number;
  skor: number;
  /** Persentase konsep yang disebut di transkrip (0–100); `null` bila transkrip tidak diberikan atau peta kosong. */
  ditemukan: number | null;
}

export function scoreNovak(peta: SummaryLayers["peta"], transcript?: ReadonlyMap<number, string>): NovakScore {
  const names = new Map<string, string>();
  for (const k of peta.konsep) {
    const key = conceptKey(k.nama);
    if (key && !names.has(key)) names.set(key, k.nama);
  }
  const keys = [...names.keys()];
  const seen = new Set<string>();
  const edges: Array<{ from: string; to: string; weight: number }> = [];
  for (const h of peta.hubungan) {
    const from = conceptKey(h.dari);
    const to = conceptKey(h.ke);
    const id = `${from}|${to}|${h.label.trim().toLowerCase()}`;
    if (from === to || !names.has(from) || !names.has(to) || !h.label.trim() || seen.has(id)) continue;
    seen.add(id);
    edges.push({ from, to, weight: 1 });
  }

  // Pohon BFS dari konsep pusat (PageRank tertinggi), tanpa arah.
  const neighbors = new Map<string, string[]>(keys.map((k) => [k, []]));
  for (const e of edges) {
    neighbors.get(e.from)!.push(e.to);
    neighbors.get(e.to)!.push(e.from);
  }
  const root = topKey(keys, pageRank(keys, edges));
  const depth = new Map<string, number>();
  const parent = new Map<string, string>();
  const children = new Map<string, number>();
  if (root !== null) {
    depth.set(root, 0);
    const queue = [root];
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      for (const next of neighbors.get(current)!) {
        if (depth.has(next)) continue;
        depth.set(next, depth.get(current)! + 1);
        parent.set(next, current);
        children.set(current, (children.get(current) ?? 0) + 1);
        queue.push(next);
      }
    }
  }
  const tingkat = Math.max(0, ...depth.values());
  const cabang = [...children.values()].filter((n) => n >= 2).length;
  // Setiap pasangan konsep yang tersambung dihitung sekali; yang bukan sisi pohon adalah garis silang.
  const pairs = new Set(edges.map((e) => [e.from, e.to].sort().join("|")));
  const treeEdges = [...parent].map(([child, p]) => [child, p].sort().join("|"));
  const garisSilang = [...pairs].filter((p) => !treeEdges.includes(p)).length;
  const proposisi = edges.length;

  let ditemukan: number | null = null;
  if (transcript && keys.length > 0) {
    const text = [...transcript.values()].join(" ");
    const found = keys.filter((k) => mentions(text, names.get(k)!)).length;
    ditemukan = Math.round((found / keys.length) * 100);
  }

  return { konsep: keys.length, proposisi, tingkat, cabang, garisSilang, skor: proposisi + tingkat * 5 + cabang + garisSilang * 10, ditemukan };
}
