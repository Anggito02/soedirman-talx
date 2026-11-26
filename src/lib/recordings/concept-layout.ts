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
    relax(nodes, groupEdges);
    const minX = Math.min(...nodes.map((n) => n.x - n.w / 2)) - PAD;
    const maxX = Math.max(...nodes.map((n) => n.x + n.w / 2)) + PAD;
    const minY = Math.min(...nodes.map((n) => n.y - NODE_H / 2)) - PAD;
    const maxY = Math.max(...nodes.map((n) => n.y + NODE_H / 2)) + PAD;
    groups.push({ nodes, edges: groupEdges, viewBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } });
  }

  return { groups, loose, degree };
}

export const NODE_HEIGHT = NODE_H;
export const LABEL_HEIGHT = 20;
const LABEL_MAX = 22;
const GAP_X = 24;
const GAP_Y = 22;
/** Jarak bebas di antara tepi simpul dan tepi label hubungan di sepanjang garis. */
const EDGE_MARGIN = 22;

/** Label hubungan yang digambar (dipotong bila panjang) dan lebarnya. */
export function edgeLabel(label: string): { text: string; w: number } {
  const text = label.length > LABEL_MAX ? `${label.slice(0, LABEL_MAX - 1)}…` : label;
  return { text, w: text.length * 6.8 + 16 };
}

/** Setengah panjang sebuah kotak (lebar w, tinggi h) diukur sepanjang arah satuan (ux, uy). */
const halfAlong = (w: number, h: number, ux: number, uy: number) =>
  Math.min(ux === 0 ? Infinity : w / 2 / Math.abs(ux), uy === 0 ? Infinity : h / 2 / Math.abs(uy));

/**
 * Merenggangkan tata letak awal sampai tidak ada simpul yang bertumpuk dan setiap garis cukup panjang untuk
 * labelnya, tanpa label menutupi simpul lain. Deterministik (tanpa acak) supaya peta yang sama selalu digambar
 * sama. Konsep pusat tetap di titik (0, 0).
 */
function relax(nodes: PlacedNode[], edges: PlacedEdge[]): void {
  if (nodes.length < 2) return;
  const at = new Map(nodes.map((n, i) => [n.key, i]));
  const links = edges.map((e) => ({ a: at.get(e.from)!, b: at.get(e.to)!, lw: edgeLabel(e.label).w }));
  const pinned = nodes.findIndex((n) => n.level === 0);
  const fx = new Array<number>(nodes.length).fill(0);
  const fy = new Array<number>(nodes.length).fill(0);
  const push = (i: number, x: number, y: number) => {
    fx[i] += x;
    fy[i] += y;
  };

  // Kelompok besar (puluhan konsep ke atas) memakai putaran lebih sedikit: biaya tiap putaran tumbuh kuadratik, dan
  // peta besar digambar di HP (docs/PLAN.md bagian 33, perbaikan release-gate).
  const rounds = nodes.length > 60 ? 160 : 500;
  const settle = Math.round(rounds * 0.7);
  for (let iter = 0; iter < rounds; iter++) {
    fx.fill(0);
    fy.fill(0);
    const late = iter >= settle; // putaran terakhir: hanya membereskan tumpukan.

    for (const { a, b, lw } of links) {
      const A = nodes[a];
      const B = nodes[b];
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const dist = Math.hypot(dx, dy) || 0.01;
      const ux = dx / dist;
      const uy = dy / dist;
      // Label ada di tengah garis, jadi tiap separuh garis harus memuat simpul terbesar dan separuh label.
      const rest =
        2 * Math.max(halfAlong(A.w, NODE_H, ux, uy), halfAlong(B.w, NODE_H, ux, uy)) +
        halfAlong(lw, LABEL_HEIGHT, ux, uy) +
        EDGE_MARGIN * 2;
      // Terlalu pendek selalu didorong; terlalu panjang hanya ditarik pelan, dan tidak lagi di putaran akhir.
      const diff = dist - rest;
      const k = diff < 0 ? 0.5 : late ? 0 : 0.04;
      push(a, ux * diff * k * 0.5, uy * diff * k * 0.5);
      push(b, -ux * diff * k * 0.5, -uy * diff * k * 0.5);

      // Label di tengah garis tidak boleh menutupi simpul lain.
      const mx = (A.x + B.x) / 2;
      const my = (A.y + B.y) / 2;
      for (const [c, C] of nodes.entries()) {
        const ox = (lw + C.w) / 2 + 8 - Math.abs(C.x - mx);
        const oy = (LABEL_HEIGHT + NODE_H) / 2 + 8 - Math.abs(C.y - my);
        if (ox <= 0 || oy <= 0) continue;
        if (c === a || c === b) {
          // Ujung garis sendiri menutupi label: garis diperpanjang.
          const grow = Math.min(ox, oy) * 0.5;
          push(a, -ux * grow, -uy * grow);
          push(b, ux * grow, uy * grow);
          continue;
        }
        const sx = C.x - mx >= 0 ? 1 : -1;
        const sy = C.y - my >= 0 ? 1 : -1;
        if (ox < oy) {
          push(c, sx * ox * 0.6, 0);
          push(a, -sx * ox * 0.2, 0);
          push(b, -sx * ox * 0.2, 0);
        } else {
          push(c, 0, sy * oy * 0.6);
          push(a, 0, -sy * oy * 0.2);
          push(b, 0, -sy * oy * 0.2);
        }
      }
    }

    // Label hubungan tidak boleh saling tindih: kedua garis digeser menjauh.
    for (let p = 0; p < links.length; p++) {
      for (let q = p + 1; q < links.length; q++) {
        const L1 = links[p];
        const L2 = links[q];
        const m1x = (nodes[L1.a].x + nodes[L1.b].x) / 2;
        const m1y = (nodes[L1.a].y + nodes[L1.b].y) / 2;
        const m2x = (nodes[L2.a].x + nodes[L2.b].x) / 2;
        const m2y = (nodes[L2.a].y + nodes[L2.b].y) / 2;
        const ox = (L1.lw + L2.lw) / 2 + 8 - Math.abs(m2x - m1x);
        const oy = LABEL_HEIGHT + 8 - Math.abs(m2y - m1y);
        if (ox <= 0 || oy <= 0) continue;
        const horizontal = ox / (L1.lw + L2.lw) < oy / LABEL_HEIGHT;
        const sx = m2x - m1x > 0 || (m2x === m1x && p % 2 === 0) ? 1 : -1;
        const sy = m2y - m1y > 0 || (m2y === m1y && p % 2 === 1) ? 1 : -1;
        const dx = horizontal ? sx * ox * 0.25 : 0;
        const dy = horizontal ? 0 : sy * oy * 0.25;
        for (const i of [L1.a, L1.b]) push(i, -dx, -dy);
        for (const i of [L2.a, L2.b]) push(i, dx, dy);
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const A = nodes[i];
        const B = nodes[j];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const ox = (A.w + B.w) / 2 + GAP_X - Math.abs(dx);
        const oy = NODE_H + GAP_Y - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          // Geser ke arah tumpukan yang paling dangkal; arah cadangan tetap deterministik.
          const sx = dx > 0 || (dx === 0 && i % 2 === 0) ? 1 : -1;
          const sy = dy > 0 || (dy === 0 && i % 2 === 1) ? 1 : -1;
          if (ox / ((A.w + B.w) / 2) < oy / NODE_H) {
            push(i, -sx * ox * 0.5, 0);
            push(j, sx * ox * 0.5, 0);
          } else {
            push(i, 0, -sy * oy * 0.5);
            push(j, 0, sy * oy * 0.5);
          }
        } else if (!late) {
          // Tolakan lemah jarak jauh supaya peta tidak menggumpal.
          const d2 = Math.max(dx * dx + dy * dy, 400);
          const f = 9000 / d2;
          const d = Math.sqrt(d2);
          push(i, (-dx / d) * f, (-dy / d) * f);
          push(j, (dx / d) * f, (dy / d) * f);
        }
      }
    }

    let moved = 0;
    for (let i = 0; i < nodes.length; i++) {
      if (i === pinned) continue;
      // Batasi langkah supaya tidak berayun.
      const step = Math.hypot(fx[i], fy[i]);
      const scale = step > 40 ? 40 / step : 1;
      nodes[i].x += fx[i] * scale;
      nodes[i].y += fy[i] * scale;
      moved = Math.max(moved, step);
    }
    if (pinned >= 0) {
      // Konsep pusat menahan diri: dorongan padanya diteruskan ke yang lain sebagai geseran seluruh peta.
      const px = fx[pinned];
      const py = fy[pinned];
      if (px !== 0 || py !== 0) {
        for (let i = 0; i < nodes.length; i++) {
          if (i === pinned) continue;
          nodes[i].x -= px;
          nodes[i].y -= py;
        }
      }
    }
    if (late && moved < 0.05) break;
  }
}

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
