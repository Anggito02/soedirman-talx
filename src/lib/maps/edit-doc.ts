import { z } from "zod";

/**
 * Dokumen suntingan mind map dan peta konsep (docs/PLAN.md bagian 35). Disimpan di `map_edits.doc` dan selalu
 * divalidasi skema ini sebelum disimpan dan sesudah dibaca. Batas ukuran menjaga satu baris tetap kecil.
 */

export const MAP_KINDS = ["mindmap", "concept"] as const;
export type MapKind = (typeof MAP_KINDS)[number];

/** Batas dokumen; JSON yang lebih besar ditolak sebelum menyentuh database. */
export const MAX_DOC_BYTES = 200_000;
export const MAX_MINDMAP_NODES = 500;
export const MAX_MINDMAP_DEPTH = 6;
export const MAX_CONCEPTS = 400;
export const MAX_RELATIONS = 1500;
export const MAX_CLOUDS = 60;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
/** Warna dipilih dari palet token peta (`--peta-1` sampai `--peta-8`), bukan kode warna bebas. */
const color = z.number().int().min(1).max(8);
const origin = z.enum(["ai", "user"]);

export const MIND_MAP_MARKS = ["penting", "selesai"] as const;

export interface MindMapEditNode {
  id: string;
  text: string;
  note?: string;
  color?: number;
  marks?: Array<(typeof MIND_MAP_MARKS)[number]>;
  /** Menit rekaman yang dirujuk (milidetik), boleh kosong. */
  ms: number | null;
  origin: "ai" | "user";
  /** Jenis butir AI aslinya (mis. "usulan", "kutipan"), untuk lencana. */
  kind?: string;
  by?: string;
  children: MindMapEditNode[];
}

const mindMapNode: z.ZodType<MindMapEditNode> = z.lazy(() =>
  z.object({
    id,
    text: text(1000),
    note: z.string().trim().max(2000).optional(),
    color: color.optional(),
    marks: z.array(z.enum(MIND_MAP_MARKS)).max(2).optional(),
    ms: z.number().int().min(0).max(24 * 3600 * 1000).nullable(),
    origin,
    kind: z.string().max(30).optional(),
    by: z.string().max(200).optional(),
    children: z.array(mindMapNode).max(200),
  }),
);

function walk(nodes: MindMapEditNode[], depth: number, visit: (node: MindMapEditNode, depth: number) => void) {
  for (const node of nodes) {
    visit(node, depth);
    walk(node.children, depth + 1, visit);
  }
}

export const mindMapDocSchema = z
  .object({
    center: text(300),
    form: z.enum(["dasar", "rapat", "interview", "pembelajaran"]),
    branches: z.array(mindMapNode).max(200),
  })
  .superRefine((doc, ctx) => {
    const ids = new Set<string>();
    let count = 0;
    let deepest = 0;
    walk(doc.branches, 1, (node, depth) => {
      count++;
      deepest = Math.max(deepest, depth);
      if (ids.has(node.id)) ctx.addIssue({ code: "custom", message: `id simpul ganda: ${node.id}` });
      ids.add(node.id);
    });
    if (count > MAX_MINDMAP_NODES) ctx.addIssue({ code: "custom", message: "mind map terlalu besar" });
    if (deepest > MAX_MINDMAP_DEPTH) ctx.addIssue({ code: "custom", message: "mind map terlalu dalam" });
  });
export type MindMapDoc = z.infer<typeof mindMapDocSchema>;

export const conceptDocSchema = z
  .object({
    clouds: z.array(z.object({ id, judul: text(200), color: color.optional() })).max(MAX_CLOUDS),
    concepts: z
      .array(
        z.object({
          key: id,
          nama: text(200),
          definisi: z.string().trim().max(1000),
          cloud: id,
          /** Posisi hasil digeser di kanvas, relatif terhadap awannya; kosong berarti tata letak otomatis. */
          x: z.number().finite().min(-100_000).max(100_000).optional(),
          y: z.number().finite().min(-100_000).max(100_000).optional(),
          origin,
        }),
      )
      .max(MAX_CONCEPTS),
    relations: z
      .array(z.object({ from: id, to: id, label: z.string().trim().max(200), origin }))
      .max(MAX_RELATIONS),
  })
  .superRefine((doc, ctx) => {
    const clouds = new Set(doc.clouds.map((c) => c.id));
    const keys = new Set<string>();
    for (const concept of doc.concepts) {
      if (keys.has(concept.key)) ctx.addIssue({ code: "custom", message: `kunci konsep ganda: ${concept.key}` });
      keys.add(concept.key);
      if (!clouds.has(concept.cloud)) ctx.addIssue({ code: "custom", message: `awan tidak ada: ${concept.cloud}` });
    }
    for (const relation of doc.relations) {
      if (!keys.has(relation.from) || !keys.has(relation.to) || relation.from === relation.to) {
        ctx.addIssue({ code: "custom", message: "hubungan merujuk konsep yang tidak ada" });
      }
    }
  });
export type ConceptDoc = z.infer<typeof conceptDocSchema>;

export type MapDoc<K extends MapKind> = K extends "mindmap" ? MindMapDoc : ConceptDoc;

/**
 * Memvalidasi dokumen untuk jenis peta tertentu, termasuk batas ukuran JSON-nya. Ukuran dihitung dalam byte UTF-8,
 * seperti batas CHECK di database, supaya teks beraksara non-Latin tidak lolos di sini lalu ditolak database.
 */
/** Dokumen yang lolos validasi, membawa jenisnya, supaya pemakai tidak perlu cast (temuan LOW release-gate bagian 35). */
export type ParsedMapDoc = { kind: "mindmap"; doc: MindMapDoc } | { kind: "concept"; doc: ConceptDoc };

export function parseMapDoc(kind: MapKind, value: unknown): ({ ok: true } & ParsedMapDoc) | { ok: false; error: string } {
  const size = new TextEncoder().encode(JSON.stringify(value ?? null)).length;
  if (size > MAX_DOC_BYTES) return { ok: false, error: "Peta terlalu besar untuk disimpan." };
  const invalid = { ok: false as const, error: "Isi peta tidak sah." };
  if (kind === "mindmap") {
    const parsed = mindMapDocSchema.safeParse(value);
    return parsed.success ? { ok: true, kind, doc: parsed.data } : invalid;
  }
  const parsed = conceptDocSchema.safeParse(value);
  return parsed.success ? { ok: true, kind, doc: parsed.data } : invalid;
}
