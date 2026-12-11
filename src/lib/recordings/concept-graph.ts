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
  if (n === 0) return new Map();

  // Array angka, bukan Map per iterasi: peta berawan disusun di setiap render halaman, dan batas CPU Worker paket
  // gratis 10 ms (docs/PLAN.md bagian 33, perbaikan release-gate).
  const index = new Map(keys.map((k, i) => [k, i]));
  const from: number[] = [];
  const to: number[] = [];
  const weight: number[] = [];
  const total = new Float64Array(n);
  for (const e of edges) {
    const a = index.get(e.from);
    const b = index.get(e.to);
    const w = Math.max(0, e.weight);
    // Sisi berbobot 0 (atau bukan angka) dilewati: tanpa ini, konsep yang hanya punya sisi seperti itu membagi dengan 0
    // dan PageRank menjadi NaN.
    if (a === undefined || b === undefined || a === b || !(w > 0)) continue;
    from.push(a, b);
    to.push(b, a);
    weight.push(w, w);
    total[a] += w;
    total[b] += w;
  }

  let rank = new Float64Array(n).fill(1 / n);
  let next = new Float64Array(n);
  for (let iter = 0; iter < iterations; iter++) {
    // Konsep tanpa hubungan membagi nilainya rata ke semua konsep.
    let dangling = 0;
    for (let i = 0; i < n; i++) if (total[i] === 0) dangling += rank[i];
    next.fill((1 - damping) / n + (damping * dangling) / n);
    for (let e = 0; e < from.length; e++) next[to[e]] += (damping * rank[from[e]] * weight[e]) / total[from[e]];
    [rank, next] = [next, rank];
  }
  return new Map(keys.map((k, i) => [k, rank[i]]));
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

/**
 * Deteksi komunitas Louvain (Blondel dkk., 2008) dengan bobot, tanpa arah: konsep yang saling rapat dikelompokkan.
 * Urutan pemeriksaan mengikuti `keys` dan seri dimenangkan komunitas yang sudah ada, jadi hasilnya deterministik.
 * Mengembalikan nomor komunitas per kunci (0, 1, …, urut kemunculan pertama). Konsep tanpa hubungan menjadi
 * komunitasnya sendiri.
 */
export function louvain(keys: readonly string[], edges: readonly WeightedEdge[]): Map<string, number> {
  const index = new Map(keys.map((k, i) => [k, i]));
  let adj: Array<Map<number, number>> = keys.map(() => new Map());
  for (const e of edges) {
    const a = index.get(e.from);
    const b = index.get(e.to);
    const w = Math.max(0, e.weight);
    if (a === undefined || b === undefined || a === b || w === 0) continue;
    adj[a].set(b, (adj[a].get(b) ?? 0) + w);
    adj[b].set(a, (adj[b].get(a) ?? 0) + w);
  }
  // membership[node asli] = simpul di graf teragregasi saat ini.
  let membership = keys.map((_, i) => i);

  for (let level = 0; level < 20; level++) {
    const n = adj.length;
    const degree = adj.map((m) => [...m.values()].reduce((s, w) => s + w, 0));
    const m2 = degree.reduce((s, d) => s + d, 0);
    if (m2 === 0) break;
    const comm = adj.map((_, i) => i);
    const tot = [...degree];
    let movedAny = false;
    for (let pass = 0; pass < 50; pass++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        const current = comm[i];
        tot[current] -= degree[i];
        const toComm = new Map<number, number>();
        for (const [j, w] of adj[i]) {
          if (j === i) continue;
          toComm.set(comm[j], (toComm.get(comm[j]) ?? 0) + w);
        }
        let best = current;
        let bestGain = (toComm.get(current) ?? 0) - (tot[current] * degree[i]) / m2;
        for (const [c, w] of [...toComm].sort((x, y) => x[0] - y[0])) {
          const gain = w - (tot[c] * degree[i]) / m2;
          if (gain > bestGain + 1e-12) {
            best = c;
            bestGain = gain;
          }
        }
        comm[i] = best;
        tot[best] += degree[i];
        if (best !== current) moved = true;
      }
      if (!moved) break;
      movedAny = true;
    }
    if (!movedAny) break;

    // Agregasi: tiap komunitas menjadi satu simpul; bobot di dalam komunitas menjadi putaran ke dirinya sendiri.
    const renumber = new Map<number, number>();
    for (const c of comm) if (!renumber.has(c)) renumber.set(c, renumber.size);
    const next: Array<Map<number, number>> = Array.from({ length: renumber.size }, () => new Map());
    for (let i = 0; i < n; i++) {
      const ci = renumber.get(comm[i])!;
      for (const [j, w] of adj[i]) {
        const cj = renumber.get(comm[j])!;
        next[ci].set(cj, (next[ci].get(cj) ?? 0) + w);
      }
    }
    membership = membership.map((node) => renumber.get(comm[node])!);
    adj = next;
  }

  const order = new Map<number, number>();
  for (const c of membership) if (!order.has(c)) order.set(c, order.size);
  return new Map(keys.map((k, i) => [k, order.get(membership[i])!]));
}

/**
 * Betweenness centrality (Brandes, 2001), tanpa bobot dan tanpa arah: seberapa sering sebuah konsep berada di jalur
 * terpendek antara konsep lain. Konsep penghubung antarkelompok bernilai tinggi.
 */
export function betweenness(keys: readonly string[], edges: readonly WeightedEdge[]): Map<string, number> {
  const index = new Map(keys.map((k, i) => [k, i]));
  const neighbors: number[][] = keys.map(() => []);
  for (const e of edges) {
    const a = index.get(e.from);
    const b = index.get(e.to);
    if (a === undefined || b === undefined || a === b) continue;
    if (!neighbors[a].includes(b)) neighbors[a].push(b);
    if (!neighbors[b].includes(a)) neighbors[b].push(a);
  }
  const score = new Array<number>(keys.length).fill(0);
  for (let s = 0; s < keys.length; s++) {
    const stack: number[] = [];
    const preds: number[][] = keys.map(() => []);
    const sigma = new Array<number>(keys.length).fill(0);
    const dist = new Array<number>(keys.length).fill(-1);
    sigma[s] = 1;
    dist[s] = 0;
    const queue = [s];
    for (let q = 0; q < queue.length; q++) {
      const v = queue[q];
      stack.push(v);
      for (const w of neighbors[v]) {
        if (dist[w] < 0) {
          dist[w] = dist[v] + 1;
          queue.push(w);
        }
        if (dist[w] === dist[v] + 1) {
          sigma[w] += sigma[v];
          preds[w].push(v);
        }
      }
    }
    const delta = new Array<number>(keys.length).fill(0);
    while (stack.length > 0) {
      const w = stack.pop()!;
      for (const v of preds[w]) delta[v] += (sigma[v] / sigma[w]) * (1 + delta[w]);
      if (w !== s) score[w] += delta[w];
    }
  }
  // Tanpa arah: setiap pasangan terhitung dua kali.
  return new Map(keys.map((k, i) => [k, score[i] / 2]));
}
