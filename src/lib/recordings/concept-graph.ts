/**
 * Analisis graf untuk peta konsep (docs/PLAN.md bagian 33), tanpa AI. Fungsi murni dan deterministik, supaya peta
 * yang sama selalu memberi hasil yang sama.
 */

export interface WeightedEdge {
  from: string;
  to: string;
  /** Bobot hubungan; makin besar makin kuat. */
  weight: number;
}

/**
 * PageRank tanpa arah dengan bobot: konsep penting bila tersambung ke konsep penting lain. Arah panah di peta konsep
 * adalah arah kalimat ("A dibiayai B"), bukan arah kepentingan, jadi hubungan dihitung dua arah.
 */
export function pageRank(
  keys: readonly string[],
  edges: readonly WeightedEdge[],
  { damping = 0.85, iterations = 60 }: { damping?: number; iterations?: number } = {},
): Map<string, number> {
  const n = keys.length;
  const rank = new Map<string, number>(keys.map((k) => [k, n === 0 ? 0 : 1 / n]));
  if (n === 0) return rank;

  const neighbors = new Map<string, Array<{ key: string; weight: number }>>(keys.map((k) => [k, []]));
  for (const e of edges) {
    if (e.from === e.to || !neighbors.has(e.from) || !neighbors.has(e.to)) continue;
    const w = Math.max(0, e.weight);
    neighbors.get(e.from)!.push({ key: e.to, weight: w });
    neighbors.get(e.to)!.push({ key: e.from, weight: w });
  }
  const total = new Map([...neighbors].map(([k, list]) => [k, list.reduce((sum, x) => sum + x.weight, 0)]));

  for (let i = 0; i < iterations; i++) {
    // Konsep tanpa hubungan membagi nilainya rata ke semua konsep.
    let dangling = 0;
    for (const k of keys) if ((total.get(k) ?? 0) === 0) dangling += rank.get(k)!;
    const next = new Map<string, number>(keys.map((k) => [k, (1 - damping) / n + (damping * dangling) / n]));
    for (const k of keys) {
      const sum = total.get(k) ?? 0;
      if (sum === 0) continue;
      const share = (damping * rank.get(k)!) / sum;
      for (const nb of neighbors.get(k)!) next.set(nb.key, next.get(nb.key)! + share * nb.weight);
    }
    for (const k of keys) rank.set(k, next.get(k)!);
  }
  return rank;
}

/** Kunci dengan nilai tertinggi; seri dimenangkan yang lebih dulu di `keys`. */
export function topKey(keys: readonly string[], score: ReadonlyMap<string, number>): string | null {
  let best: string | null = null;
  let bestScore = -Infinity;
  for (const k of keys) {
    const s = score.get(k) ?? 0;
    if (s > bestScore + 1e-12) {
      best = k;
      bestScore = s;
    }
  }
  return best;
}
