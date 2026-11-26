import type { MindMap, MindMapKind, MindMapNode } from "@/lib/recordings/mindmap";
import type { MindMapDoc, MindMapEditNode } from "./edit-doc";

/**
 * Mind map yang bisa disunting (docs/PLAN.md bagian 35): konversi antara mind map hasil AI dan dokumen suntingan, dan
 * operasi pohon untuk editor. Semua fungsi murni dan tidak mengubah masukannya.
 */

const MIND_MAP_KINDS = new Set<MindMapKind>([
  "topik",
  "tindak-lanjut",
  "perbedaan",
  "teks",
  "isu",
  "usulan",
  "pro",
  "kontra",
  "keputusan",
  "tema",
  "kode",
  "kutipan",
  "konsep",
  "contoh",
]);

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Dokumen awal dari mind map AI: setiap simpul mendapat id berdasarkan posisinya dan asal `ai`. */
export function mindMapToDoc(map: MindMap): MindMapDoc {
  const convert = (node: MindMapNode, id: string): MindMapEditNode => ({
    id,
    text: clip(node.text.trim() || "…", 1000),
    ms: node.ms,
    origin: "ai",
    kind: node.kind,
    ...(node.by ? { by: clip(node.by, 200) } : {}),
    children: node.children.map((child, i) => convert(child, `${id}-${i}`)),
  });
  return {
    center: clip(map.center.trim() || "Mind map", 300),
    form: map.form,
    branches: map.branches.map((branch, i) => convert(branch, `n${i}`)),
  };
}

/** Mind map untuk ditampilkan dari dokumen suntingan; catatan, warna, dan penanda ikut. */
export function docToMindMap(doc: MindMapDoc): MindMap {
  const convert = (node: MindMapEditNode): MindMapNode => ({
    kind: node.kind && MIND_MAP_KINDS.has(node.kind as MindMapKind) ? (node.kind as MindMapKind) : "teks",
    text: node.text,
    ms: node.ms,
    ...(node.by ? { by: node.by } : {}),
    ...(node.note ? { note: node.note } : {}),
    ...(node.color ? { color: node.color } : {}),
    ...(node.marks?.length ? { marks: node.marks } : {}),
    children: node.children.map(convert),
  });
  return { center: doc.center, form: doc.form, branches: doc.branches.map(convert) };
}

/** Sidik bahan AI: berubah bila mind map AI berubah (mis. summary disusun ulang). */
export async function sourceHashOf(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- Operasi pohon untuk editor ----------

type Nodes = MindMapEditNode[];

/** Id baru yang belum dipakai di dokumen. */
export function newNodeId(doc: MindMapDoc): string {
  const used = new Set<string>();
  const visit = (nodes: Nodes) => nodes.forEach((n) => (used.add(n.id), visit(n.children)));
  visit(doc.branches);
  for (let i = 0; ; i++) {
    const id = `u${i}`;
    if (!used.has(id)) return id;
  }
}

/** Lokasi simpul: daftar saudaranya, posisinya di daftar itu, dan id induknya (`null` bila cabang utama). */
export function locate(nodes: Nodes, id: string, parent: string | null = null): { siblings: Nodes; index: number; parent: string | null } | null {
  const index = nodes.findIndex((n) => n.id === id);
  if (index >= 0) return { siblings: nodes, index, parent };
  for (const node of nodes) {
    const found = locate(node.children, id, node.id);
    if (found) return found;
  }
  return null;
}

export function findNode(nodes: Nodes, id: string): MindMapEditNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNode(node.children, id);
    if (found) return found;
  }
  return null;
}

/**
 * Seperti `map`, tetapi mengembalikan array yang sama bila tidak ada butir yang berubah. Simpul yang tidak tersentuh
 * tetap objek yang sama, jadi baris `memo` di penyunting tidak dirender ulang (perbaikan release-gate bagian 35).
 */
function mapChanged(nodes: Nodes, fn: (node: MindMapEditNode) => MindMapEditNode): Nodes {
  let changed = false;
  const out = nodes.map((n) => {
    const next = fn(n);
    if (next !== n) changed = true;
    return next;
  });
  return changed ? out : nodes;
}

/** Mengganti daftar anak milik `parent` (atau cabang utama bila `null`). */
function withChildren(doc: MindMapDoc, parent: string | null, update: (children: Nodes) => Nodes): MindMapDoc {
  if (parent === null) return { ...doc, branches: update(doc.branches) };
  const visit = (nodes: Nodes): Nodes =>
    mapChanged(nodes, (n) => {
      if (n.id === parent) return { ...n, children: update(n.children) };
      const children = visit(n.children);
      return children === n.children ? n : { ...n, children };
    });
  return { ...doc, branches: visit(doc.branches) };
}

export function updateNode(doc: MindMapDoc, id: string, patch: Partial<Omit<MindMapEditNode, "id" | "children">>): MindMapDoc {
  const visit = (nodes: Nodes): Nodes =>
    mapChanged(nodes, (n) => {
      if (n.id === id) return { ...n, ...patch };
      const children = visit(n.children);
      return children === n.children ? n : { ...n, children };
    });
  const branches = visit(doc.branches);
  return branches === doc.branches ? doc : { ...doc, branches };
}

const blank = (id: string, text: string): MindMapEditNode => ({ id, text, ms: null, origin: "user", children: [] });

/** Menambah ranting di bawah `parent` (atau cabang utama bila `null`); mengembalikan dokumen dan id simpul baru. */
export function addChild(doc: MindMapDoc, parent: string | null, text: string): { doc: MindMapDoc; id: string } {
  const id = newNodeId(doc);
  return { doc: withChildren(doc, parent, (children) => [...children, blank(id, text)]), id };
}

/** Menambah simpul tepat sesudah `id`, di tingkat yang sama. */
export function addSibling(doc: MindMapDoc, after: string, text: string): { doc: MindMapDoc; id: string } {
  const where = locate(doc.branches, after);
  if (!where) return addChild(doc, null, text);
  const id = newNodeId(doc);
  return {
    doc: withChildren(doc, where.parent, (children) => [...children.slice(0, where.index + 1), blank(id, text), ...children.slice(where.index + 1)]),
    id,
  };
}

export function removeNode(doc: MindMapDoc, id: string): MindMapDoc {
  const visit = (nodes: Nodes): Nodes => nodes.filter((n) => n.id !== id).map((n) => ({ ...n, children: visit(n.children) }));
  return { ...doc, branches: visit(doc.branches) };
}

/** Menggeser simpul satu langkah ke atas (-1) atau ke bawah (+1) di antara saudaranya. */
export function moveNode(doc: MindMapDoc, id: string, step: -1 | 1): MindMapDoc {
  const where = locate(doc.branches, id);
  if (!where) return doc;
  const target = where.index + step;
  if (target < 0 || target >= where.siblings.length) return doc;
  return withChildren(doc, where.parent, (children) => {
    const next = [...children];
    [next[where.index], next[target]] = [next[target], next[where.index]];
    return next;
  });
}

/** Menjadikan simpul anak terakhir dari saudara di atasnya. */
export function indentNode(doc: MindMapDoc, id: string): MindMapDoc {
  const where = locate(doc.branches, id);
  if (!where || where.index === 0) return doc;
  const node = where.siblings[where.index];
  const newParent = where.siblings[where.index - 1].id;
  const removed = removeNode(doc, id);
  return withChildren(removed, newParent, (children) => [...children, node]);
}

/** Menaikkan simpul satu tingkat: menjadi saudara tepat sesudah induknya (ranting menjadi cabang bila induknya cabang). */
export function outdentNode(doc: MindMapDoc, id: string): MindMapDoc {
  const where = locate(doc.branches, id);
  if (!where || where.parent === null) return doc;
  const node = where.siblings[where.index];
  const parentWhere = locate(doc.branches, where.parent);
  if (!parentWhere) return doc;
  const removed = removeNode(doc, id);
  const after = locate(removed.branches, where.parent);
  if (!after) return doc;
  return withChildren(removed, after.parent, (children) => [...children.slice(0, after.index + 1), node, ...children.slice(after.index + 1)]);
}

/** Memindahkan simpul menjadi anak terakhir `parent` (atau cabang utama bila `null`). Tidak boleh ke dalam dirinya. */
export function moveInto(doc: MindMapDoc, id: string, parent: string | null): MindMapDoc {
  if (id === parent) return doc;
  const node = findNode(doc.branches, id);
  if (!node || (parent !== null && findNode(node.children, parent))) return doc;
  return withChildren(removeNode(doc, id), parent, (children) => [...children, node]);
}

/** Daftar datar simpul beserta kedalamannya, untuk mode daftar dan pilihan "pindah ke". */
export function flatten(doc: MindMapDoc): Array<{ node: MindMapEditNode; depth: number; parent: string | null }> {
  const out: Array<{ node: MindMapEditNode; depth: number; parent: string | null }> = [];
  const visit = (nodes: Nodes, depth: number, parent: string | null) => {
    for (const node of nodes) {
      out.push({ node, depth, parent });
      visit(node.children, depth + 1, node.id);
    }
  };
  visit(doc.branches, 0, null);
  return out;
}

/** Mengganti teks yang bisa dibaca (pusat, teks, catatan, pengusul) lewat `fn`, mis. untuk menyamarkan nama. */
export function mapMindMapDocText(doc: MindMapDoc, fn: (text: string) => string): MindMapDoc {
  const convert = (node: MindMapEditNode): MindMapEditNode => ({
    ...node,
    text: fn(node.text),
    ...(node.note ? { note: fn(node.note) } : {}),
    ...(node.by ? { by: fn(node.by) } : {}),
    children: node.children.map(convert),
  });
  return { ...doc, center: fn(doc.center), branches: doc.branches.map(convert) };
}
