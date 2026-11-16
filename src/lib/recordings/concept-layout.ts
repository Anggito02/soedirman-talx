/**
 * Tata letak peta konsep: konsep pusat di tengah, konsep yang terhubung melingkar di sekelilingnya
 * lapis demi lapis. Konsep tanpa hubungan tidak digambar sebagai simpul terapung; ia dipisah ke `loose`.
 */

export interface Konsep {
  nama: string;
  definisi: string;
}

export interface Hubungan {
  dari: string;
  ke: string;
  label: string;
}

export interface PlacedNode {
  key: string;
  nama: string;
  /** Nama untuk digambar, dipotong bila panjang. */
  shown: string;
  x: number;
  y: number;
  w: number;
  level: number;
}

export interface PlacedEdge {
  from: string;
  to: string;
  label: string;
  /** Hubungan ke konsep yang sudah punya induk; digambar lebih tipis. */
  cross: boolean;
}

export interface ConceptGroup {
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  viewBox: { x: number; y: number; w: number; h: number };
}

export interface ConceptGraph {
  groups: ConceptGroup[];
  /** Konsep yang tidak terhubung ke konsep lain. */
  loose: Konsep[];
  /** Jumlah hubungan tiap konsep, untuk mengurutkan daftar. */
  degree: Map<string, number>;
}

export const conceptKey = (name: string) => name.trim().toLowerCase();

const NODE_H = 34;
const PAD = 28;
/** Jari-jari lapis ke-n; lapis yang lebih dalam makin jauh, supaya rantai panjang tidak bertumpuk. */
const radiusX = (level: number) => (level === 0 ? 0 : 175 + (level - 1) * 170);
const radiusY = (level: number) => (level === 0 ? 0 : 115 + (level - 1) * 70);
const MAX_NAME = 22;

const nodeWidth = (name: string) => Math.min(170, Math.max(64, name.length * 7.6 + 28));

export function layoutConcepts(konsep: Konsep[], hubungan: Hubungan[]): ConceptGraph {
  const known = new Map(konsep.map((k) => [conceptKey(k.nama), k]));
  const seen = new Set<string>();
  const edges: PlacedEdge[] = [];
  for (const h of hubungan) {
    const from = conceptKey(h.dari);
    const to = conceptKey(h.ke);
    const id = `${from}|${to}|${h.label.trim().toLowerCase()}`;
    if (from === to || !known.has(from) || !known.has(to) || seen.has(id)) continue;
    seen.add(id);
    edges.push({ from, to, label: h.label.trim(), cross: false });
  }

  const adjacent = new Map<string, Set<string>>([...known.keys()].map((k) => [k, new Set<string>()]));
  for (const e of edges) {
    adjacent.get(e.from)?.add(e.to);
    adjacent.get(e.to)?.add(e.from);
  }
  const degree = new Map([...adjacent].map(([key, set]) => [key, set.size]));

  const order = [...known.keys()];
  const visited = new Set<string>();
  const groups: ConceptGroup[] = [];
  const loose: Konsep[] = [];

  // Komponen yang terhubung, dimulai dari konsep yang paling banyak hubungannya (seri: yang lebih dulu ditulis).
  const starts = [...order].sort((a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || order.indexOf(a) - order.indexOf(b));
  for (const root of starts) {
    if (visited.has(root)) continue;
    visited.add(root);
    if ((degree.get(root) ?? 0) === 0) {
      loose.push(known.get(root)!);
      continue;
    }

    const parent = new Map<string, string | null>([[root, null]]);
    const level = new Map<string, number>([[root, 0]]);
    const children = new Map<string, string[]>();
    const queue = [root];
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      for (const next of [...(adjacent.get(current) ?? [])].sort((a, b) => order.indexOf(a) - order.indexOf(b))) {
        if (parent.has(next)) continue;
        parent.set(next, current);
        level.set(next, (level.get(current) ?? 0) + 1);
        children.set(current, [...(children.get(current) ?? []), next]);
        visited.add(next);
        queue.push(next);
      }
    }

    const leaves = new Map<string, number>();
    const countLeaves = (key: string): number => {
      const kids = children.get(key) ?? [];
      const n = kids.length === 0 ? 1 : kids.reduce((sum, kid) => sum + countLeaves(kid), 0);
      leaves.set(key, n);
      return n;
    };
    countLeaves(root);

    // Makin banyak konsep, makin lebar lingkarannya.
    const spread = Math.max(1, queue.length / 8);
    const placed = new Map<string, PlacedNode>();
    const place = (key: string, from: number, to: number) => {
      const lv = level.get(key) ?? 0;
      const angle = (from + to) / 2;
      const name = known.get(key)!.nama.trim();
      const shown = name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1)}…` : name;
      placed.set(key, {
        key,
        nama: name,
        shown,
        x: Math.cos(angle) * radiusX(lv) * spread,
        y: Math.sin(angle) * radiusY(lv) * spread,
        w: nodeWidth(shown),
        level: lv,
      });
      let cursor = from;
      for (const kid of children.get(key) ?? []) {
        const span = ((to - from) * (leaves.get(kid) ?? 1)) / (leaves.get(key) ?? 1);
        place(kid, cursor, cursor + span);
        cursor += span;
      }
    };
    place(root, -Math.PI / 2, (3 * Math.PI) / 2);

    const nodes = [...placed.values()];
    const groupEdges = edges
      .filter((e) => placed.has(e.from) && placed.has(e.to))
      .map((e) => ({ ...e, cross: parent.get(e.to) !== e.from && parent.get(e.from) !== e.to }));
    const minX = Math.min(...nodes.map((n) => n.x - n.w / 2)) - PAD;
    const maxX = Math.max(...nodes.map((n) => n.x + n.w / 2)) + PAD;
    const minY = Math.min(...nodes.map((n) => n.y - NODE_H / 2)) - PAD;
    const maxY = Math.max(...nodes.map((n) => n.y + NODE_H / 2)) + PAD;
    groups.push({ nodes, edges: groupEdges, viewBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } });
  }

  return { groups, loose, degree };
}

export const NODE_HEIGHT = NODE_H;

/** Titik di tepi kotak simpul tujuan, supaya ujung panah tidak tertutup simpul. */
export function edgePoint(from: PlacedNode, to: PlacedNode): { x: number; y: number } {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (dx === 0 && dy === 0) return { x: to.x, y: to.y };
  const tx = dx === 0 ? Infinity : (to.w / 2 + 3) / Math.abs(dx);
  const ty = dy === 0 ? Infinity : (NODE_H / 2 + 3) / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: to.x + dx * t, y: to.y + dy * t };
}
