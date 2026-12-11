import { conceptKey, layoutConcepts, NODE_HEIGHT } from "./concept-layout";
import { OTHER_CLOUD, type RecordingMap } from "./recording-map";

/**
 * Tata letak peta konsep berawan (docs/PLAN.md bagian 33). Awan yang terbuka menampilkan konsepnya, disusun dengan
 * `layoutConcepts`; awan yang tertutup menjadi satu simpul berisi nama topik dan jumlah konsep. Awan berisi konsep
 * pusat ada di tengah, awan lain di sekelilingnya tanpa saling tumpuk. Deterministik.
 */

export interface MapNode {
  /** Kunci konsep, atau `awan:<id>` untuk awan yang tertutup. */
  key: string;
  kind: "concept" | "cloud";
  nama: string;
  shown: string;
  cloud: string;
  x: number;
  y: number;
  w: number;
  center: boolean;
  /** Konsep penghubung antarkelompok (peta brain). */
  bridge: boolean;
}

export interface MapEdge {
  from: string;
  to: string;
  /** Kosong bila hubungan digabung (menuju awan tertutup). */
  label: string;
  weight: number;
  weak: boolean;
  /** Jumlah hubungan yang digabung di garis ini. */
  count: number;
  /** Menghubungkan dua awan yang berbeda. */
  cross: boolean;
}

export interface CloudBox {
  id: string;
  judul: string;
  /** Nomor warna awan, urut seperti `map.clouds`; -1 untuk awan "Lain-lain". */
  color: number;
  open: boolean;
  count: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapLayout {
  nodes: MapNode[];
  edges: MapEdge[];
  clouds: CloudBox[];
  viewBox: { x: number; y: number; w: number; h: number };
}

export const cloudNodeKey = (id: string) => `awan:${id}`;

const CLOUD_PAD = 22;
const CLOUD_HEADER = 34;
const ITEM_GAP = 28;
const CLOUD_GAP = 56;
const VIEW_PAD = 24;
const MAX_NAME = 22;

const shorten = (name: string, max = MAX_NAME) => (name.length > max ? `${name.slice(0, max - 1)}…` : name);
const pillWidth = (text: string) => Math.min(190, Math.max(64, text.length * 7.6 + 28));

interface Item {
  w: number;
  h: number;
  /** Posisi isi relatif terhadap pojok kiri atas item. */
  nodes: Array<{ key: string; nama: string; shown: string; x: number; y: number; w: number }>;
}

/** Menyusun item bersebelahan per baris dengan lebar baris paling banyak `maxW`; mengembalikan ukuran total. */
function pack(items: Item[], maxW: number): { w: number; h: number; offsets: Array<{ x: number; y: number }> } {
  const offsets: Array<{ x: number; y: number }> = [];
  let x = 0;
  let y = 0;
  let rowH = 0;
  let width = 0;
  for (const item of items) {
    if (x > 0 && x + item.w > maxW) {
      x = 0;
      y += rowH + ITEM_GAP;
      rowH = 0;
    }
    offsets.push({ x, y });
    x += item.w + ITEM_GAP;
    rowH = Math.max(rowH, item.h);
    width = Math.max(width, x - ITEM_GAP);
  }
  return { w: width, h: y + rowH, offsets };
}

/**
 * Tata letak isi awan disimpan sementara (kunci: anggota dan hubungannya), supaya membuka atau menutup satu awan,
 * "Buka semua awan", dan menyembunyikan hubungan lemah tidak menghitung ulang awan yang isinya sama.
 */
const itemCache = new Map<string, Item[]>();
const ITEM_CACHE_SIZE = 64;

/** Isi awan yang terbuka: kelompok konsep yang saling tersambung, lalu konsep yang hanya tersambung ke awan lain. */
function openCloudItems(map: RecordingMap, cloudId: string): Item[] {
  // Urutan rank ikut menentukan tata letak, jadi ikut di kunci (anggota diurutkan seperti di `computeCloudItems`).
  const memberKeys = map.concepts
    .filter((c) => c.cloud === cloudId)
    .sort((a, b) => b.rank - a.rank)
    .map((c) => `${c.key}:${c.nama}`);
  const memberSet = new Set(map.concepts.filter((c) => c.cloud === cloudId).map((c) => c.key));
  const relationKeys = map.relations.filter((r) => memberSet.has(r.from) && memberSet.has(r.to)).map((r) => `${r.from}>${r.to}:${r.label}`);
  const cacheKey = `${cloudId}|${memberKeys.join(",")}|${relationKeys.join(",")}`;
  const cached = itemCache.get(cacheKey);
  if (cached) return cached;
  const items = computeCloudItems(map, cloudId);
  if (itemCache.size >= ITEM_CACHE_SIZE) itemCache.delete(itemCache.keys().next().value!);
  itemCache.set(cacheKey, items);
  return items;
}

function computeCloudItems(map: RecordingMap, cloudId: string): Item[] {
  const members = map.concepts.filter((c) => c.cloud === cloudId).sort((a, b) => b.rank - a.rank);
  const keyOfName = new Map(members.map((c) => [conceptKey(c.nama), c.key]));
  const nameOf = new Map(members.map((c) => [c.key, c.nama]));
  const inside = map.relations.filter((r) => nameOf.has(r.from) && nameOf.has(r.to));
  const graph = layoutConcepts(
    members.map((c) => ({ nama: c.nama, definisi: c.definisi })),
    inside.map((r) => ({ dari: nameOf.get(r.from)!, ke: nameOf.get(r.to)!, label: r.label })),
  );
  const items: Item[] = graph.groups.map((g) => ({
    w: g.viewBox.w,
    h: g.viewBox.h,
    nodes: g.nodes.map((n) => ({
      key: keyOfName.get(n.key) ?? n.key,
      nama: n.nama,
      shown: n.shown,
      x: n.x - g.viewBox.x,
      y: n.y - g.viewBox.y,
      w: n.w,
    })),
  }));
  for (const k of graph.loose) {
    const shown = shorten(k.nama.trim());
    const w = pillWidth(shown);
    items.push({ w, h: NODE_HEIGHT, nodes: [{ key: keyOfName.get(conceptKey(k.nama))!, nama: k.nama.trim(), shown, x: w / 2, y: NODE_HEIGHT / 2, w }] });
  }
  return items;
}

/** Memisahkan kotak yang bertumpuk; kotak pertama (awan pusat) diam di tempat. */
function separate(boxes: Array<{ x: number; y: number; w: number; h: number }>): void {
  for (let iter = 0; iter < 400; iter++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i];
        const B = boxes[j];
        const dx = B.x + B.w / 2 - (A.x + A.w / 2);
        const dy = B.y + B.h / 2 - (A.y + A.h / 2);
        const ox = (A.w + B.w) / 2 + CLOUD_GAP - Math.abs(dx);
        const oy = (A.h + B.h) / 2 + CLOUD_GAP - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const horizontal = ox / (A.w + B.w) < oy / (A.h + B.h);
        const sx = dx > 0 || (dx === 0 && j % 2 === 0) ? 1 : -1;
        const sy = dy > 0 || (dy === 0 && j % 2 === 1) ? 1 : -1;
        const share = i === 0 ? 1 : 0.5;
        if (horizontal) {
          B.x += sx * ox * share;
          if (i !== 0) A.x -= sx * ox * 0.5;
        } else {
          B.y += sy * oy * share;
          if (i !== 0) A.y -= sy * oy * 0.5;
        }
      }
    }
    if (!moved) break;
  }
}

export function layoutRecordingMap(map: RecordingMap, open: ReadonlySet<string>): MapLayout {
  const centerCloud = map.concepts.find((c) => c.key === map.center)?.cloud ?? map.clouds[0]?.id;
  const ordered = [...map.clouds].sort((a, b) => (a.id === centerCloud ? -1 : b.id === centerCloud ? 1 : 0));
  const countOf = (id: string) => map.concepts.filter((c) => c.cloud === id).length;

  const placed = ordered.map((cloud) => {
    const count = countOf(cloud.id);
    if (!open.has(cloud.id)) {
      const shown = shorten(cloud.judul, 28);
      const w = Math.max(pillWidth(shown), 120) + 40;
      const h = NODE_HEIGHT + 22;
      return { cloud, count, open: false, w, h, nodes: [] as Item["nodes"] };
    }
    const items = openCloudItems(map, cloud.id);
    const area = items.reduce((sum, it) => sum + (it.w + ITEM_GAP) * (it.h + ITEM_GAP), 0);
    const maxW = Math.max(420, Math.min(1100, Math.sqrt(area) * 1.5), ...items.map((it) => it.w));
    const packed = pack(items, maxW);
    // Posisi hasil digeser pengguna (docs/PLAN.md bagian 35) menggantikan posisi otomatis; awan melebar mengikutinya.
    const posOf = new Map(map.concepts.filter((c) => c.cloud === cloud.id && c.pos).map((c) => [c.key, c.pos!]));
    const nodes = items.flatMap((it, i) =>
      it.nodes.map((n) => {
        const pos = posOf.get(n.key);
        return pos
          ? { ...n, x: Math.max(pos.x, CLOUD_PAD + n.w / 2), y: Math.max(pos.y, CLOUD_PAD + CLOUD_HEADER + NODE_HEIGHT / 2) }
          : { ...n, x: n.x + packed.offsets[i].x + CLOUD_PAD, y: n.y + packed.offsets[i].y + CLOUD_PAD + CLOUD_HEADER };
      }),
    );
    const w = Math.max(packed.w + CLOUD_PAD * 2, pillWidth(cloud.judul) + 80, ...nodes.map((n) => n.x + n.w / 2 + CLOUD_PAD));
    const h = Math.max(packed.h + CLOUD_PAD * 2 + CLOUD_HEADER, ...nodes.map((n) => n.y + NODE_HEIGHT / 2 + CLOUD_PAD));
    return { cloud, count, open: true, w, h, nodes };
  });

  // Awan pusat di tengah, awan lain melingkar di sekitarnya, lalu dipisahkan sampai tidak bertumpuk.
  const boxes = placed.map((p, i) => {
    if (i === 0) return { x: -p.w / 2, y: -p.h / 2, w: p.w, h: p.h };
    const angle = -Math.PI / 2 + ((i - 1) / Math.max(1, placed.length - 1)) * Math.PI * 2;
    const r = (placed[0].w + p.w) / 2 + CLOUD_GAP;
    const ry = (placed[0].h + p.h) / 2 + CLOUD_GAP;
    return { x: Math.cos(angle) * r - p.w / 2, y: Math.sin(angle) * ry - p.h / 2, w: p.w, h: p.h };
  });
  separate(boxes);

  const nodes: MapNode[] = [];
  const bridgeOf = new Set(map.concepts.filter((c) => c.bridge).map((c) => c.key));
  const colorOf = (id: string) => (id === OTHER_CLOUD ? -1 : map.clouds.findIndex((c) => c.id === id));
  const clouds: CloudBox[] = placed.map((p, i) => {
    const b = boxes[i];
    if (p.open) {
      for (const n of p.nodes) {
        nodes.push({ key: n.key, kind: "concept", nama: n.nama, shown: n.shown, cloud: p.cloud.id, x: b.x + n.x, y: b.y + n.y, w: n.w, center: n.key === map.center, bridge: bridgeOf.has(n.key) });
      }
    } else {
      const label = shorten(p.cloud.judul, 28);
      nodes.push({ key: cloudNodeKey(p.cloud.id), kind: "cloud", nama: p.cloud.judul, shown: label, cloud: p.cloud.id, x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w - 16, center: false, bridge: false });
    }
    return { id: p.cloud.id, judul: p.cloud.judul, color: colorOf(p.cloud.id), open: p.open, count: p.count, x: b.x, y: b.y, w: b.w, h: b.h };
  });

  // Hubungan: ujung di awan tertutup diarahkan ke simpul awannya; garis yang sama digabung.
  const cloudOf = new Map(map.concepts.map((c) => [c.key, c.cloud]));
  const endpoint = (key: string) => {
    const cloud = cloudOf.get(key)!;
    return open.has(cloud) ? key : cloudNodeKey(cloud);
  };
  const merged = new Map<string, MapEdge>();
  for (const r of map.relations) {
    if (!cloudOf.has(r.from) || !cloudOf.has(r.to)) continue;
    const from = endpoint(r.from);
    const to = endpoint(r.to);
    if (from === to) continue;
    const cross = cloudOf.get(r.from) !== cloudOf.get(r.to);
    const collapsed = from !== r.from || to !== r.to;
    if (!collapsed) {
      merged.set(`${from}|${to}|${r.label}`, { from, to, label: r.label, weight: r.weight, weak: r.weak, count: 1, cross });
      continue;
    }
    const id = [from, to].sort().join("|");
    const found = merged.get(id);
    if (found) {
      found.weight += r.weight;
      found.count += 1;
      found.weak = found.weak && r.weak;
    } else {
      merged.set(id, { from, to, label: "", weight: r.weight, weak: r.weak, count: 1, cross: true });
    }
  }

  const minX = Math.min(...boxes.map((b) => b.x), 0) - VIEW_PAD;
  const minY = Math.min(...boxes.map((b) => b.y), 0) - VIEW_PAD;
  const maxX = Math.max(...boxes.map((b) => b.x + b.w), 0) + VIEW_PAD;
  const maxY = Math.max(...boxes.map((b) => b.y + b.h), 0) + VIEW_PAD;
  return { nodes, edges: [...merged.values()], clouds, viewBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } };
}

/** Awan yang terbuka saat peta pertama tampil: awan berisi konsep pusat. */
export function initialOpenClouds(map: RecordingMap): Set<string> {
  const cloud = map.concepts.find((c) => c.key === map.center)?.cloud ?? map.clouds[0]?.id;
  return new Set(cloud ? [cloud] : []);
}
