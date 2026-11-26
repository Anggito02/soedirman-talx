import { OTHER_CLOUD, type RecordingMap } from "@/lib/recordings/recording-map";
import type { ConceptDoc } from "./edit-doc";

/**
 * Peta konsep yang bisa disunting (docs/PLAN.md bagian 35, potongan 3): konversi antara peta berawan hasil AI
 * (`RecordingMap`) dan dokumen suntingan, dan operasi untuk editor. Semua fungsi murni.
 */

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const safeId = (id: string, fallback: string) => (/^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : fallback);

/** Dokumen awal dari peta AI. Sumber, rank, dan bobot tidak ikut; diambil lagi dari peta AI saat ditampilkan. */
export function recordingMapToDoc(map: RecordingMap): ConceptDoc {
  const cloudIds = new Map(map.clouds.map((c, i) => [c.id, safeId(c.id, `a${i}`)]));
  const keys = new Map(map.concepts.map((c, i) => [c.key, safeId(c.key, `k${i}`)]));
  return {
    clouds: map.clouds.map((c) => ({ id: cloudIds.get(c.id)!, judul: clip(c.judul.trim() || "…", 200) })),
    concepts: map.concepts
      .filter((c) => cloudIds.has(c.cloud))
      .map((c) => ({
        key: keys.get(c.key)!,
        nama: clip(c.nama.trim() || "…", 200),
        definisi: clip(c.definisi.trim(), 1000),
        cloud: cloudIds.get(c.cloud)!,
        origin: "ai" as const,
      })),
    relations: map.relations
      .filter((r) => keys.has(r.from) && keys.has(r.to) && r.from !== r.to)
      .map((r) => ({ from: keys.get(r.from)!, to: keys.get(r.to)!, label: clip(r.label.trim(), 200), origin: "ai" as const })),
  };
}

/**
 * Peta untuk ditampilkan dari dokumen suntingan. Konsep dan hubungan dari AI mendapat lagi sumber, rank, bobot, dan
 * tanda lemahnya dari peta AI; yang dibuat sendiri tanpa sumber, dengan rank kecil dan garis biasa. Posisi hasil
 * digeser ikut sebagai `pos`.
 */
export function docToRecordingMap(doc: ConceptDoc, ai: RecordingMap | null): RecordingMap {
  const aiConcept = new Map((ai?.concepts ?? []).map((c) => [c.key, c]));
  const aiRelation = new Map((ai?.relations ?? []).map((r) => [`${r.from}>${r.to}`, r]));
  const aiCloud = new Map((ai?.clouds ?? []).map((c) => [c.id, c]));
  const concepts = doc.concepts.map((c) => {
    const original = c.origin === "ai" ? aiConcept.get(c.key) : undefined;
    return {
      key: c.key,
      nama: c.nama,
      definisi: c.definisi,
      cloud: c.cloud,
      sumber: original?.sumber ?? [],
      rank: original?.rank ?? 0,
      ...(original?.bridge ? { bridge: true } : {}),
      ...(c.x !== undefined && c.y !== undefined ? { pos: { x: c.x, y: c.y } } : {}),
    };
  });
  const present = new Set(concepts.map((c) => c.key));
  const center =
    ai?.center && present.has(ai.center)
      ? ai.center
      : ([...concepts].sort((a, b) => b.rank - a.rank)[0]?.key ?? null);
  return {
    clouds: doc.clouds.map((c) => ({ id: c.id, judul: c.judul, sumber: aiCloud.get(c.id)?.sumber ?? [] })),
    concepts,
    relations: doc.relations.map((r) => {
      const original = r.origin === "ai" ? aiRelation.get(`${r.from}>${r.to}`) : undefined;
      return { from: r.from, to: r.to, label: r.label, sumber: original?.sumber ?? [], weight: original?.weight ?? 1, weak: original?.weak ?? false };
    }),
    center,
  };
}

// ---------- Operasi untuk editor ----------

const unused = (taken: Iterable<string>, prefix: string) => {
  const set = new Set(taken);
  for (let i = 0; ; i++) if (!set.has(`${prefix}${i}`)) return `${prefix}${i}`;
};

export function addCloud(doc: ConceptDoc, judul: string): { doc: ConceptDoc; id: string } {
  const id = unused(doc.clouds.map((c) => c.id), "au");
  return { doc: { ...doc, clouds: [...doc.clouds, { id, judul }] }, id };
}

export function renameCloud(doc: ConceptDoc, id: string, judul: string): ConceptDoc {
  return { ...doc, clouds: doc.clouds.map((c) => (c.id === id ? { ...c, judul } : c)) };
}

/** Menghapus awan yang sudah kosong; awan berisi konsep tidak dihapus. */
export function removeCloud(doc: ConceptDoc, id: string): ConceptDoc {
  if (doc.concepts.some((c) => c.cloud === id)) return doc;
  return { ...doc, clouds: doc.clouds.filter((c) => c.id !== id) };
}

export function addConcept(doc: ConceptDoc, cloud: string, nama: string): { doc: ConceptDoc; key: string } {
  const key = unused(doc.concepts.map((c) => c.key), "ku");
  return { doc: { ...doc, concepts: [...doc.concepts, { key, nama, definisi: "", cloud, origin: "user" }] }, key };
}

type ConceptPatch = Partial<Pick<ConceptDoc["concepts"][number], "nama" | "definisi" | "x" | "y">>;

export function updateConcept(doc: ConceptDoc, key: string, patch: ConceptPatch): ConceptDoc {
  return { ...doc, concepts: doc.concepts.map((c) => (c.key === key ? { ...c, ...patch } : c)) };
}

/** Konsep tanpa posisi hasil digeser. */
function withoutPosition<T extends { x?: number; y?: number }>(concept: T): T {
  const next = { ...concept };
  delete next.x;
  delete next.y;
  return next;
}

/** Memindah konsep ke awan lain; posisinya dibuang karena relatif terhadap awan lama. */
export function moveConcept(doc: ConceptDoc, key: string, cloud: string): ConceptDoc {
  if (!doc.clouds.some((c) => c.id === cloud)) return doc;
  return {
    ...doc,
    concepts: doc.concepts.map((c) => (c.key !== key || c.cloud === cloud ? c : { ...withoutPosition(c), cloud })),
  };
}

/** Menghapus konsep beserta hubungannya. */
export function removeConcept(doc: ConceptDoc, key: string): ConceptDoc {
  return {
    ...doc,
    concepts: doc.concepts.filter((c) => c.key !== key),
    relations: doc.relations.filter((r) => r.from !== key && r.to !== key),
  };
}

export function addRelation(doc: ConceptDoc, from: string, to: string, label: string): ConceptDoc {
  if (from === to || doc.relations.some((r) => r.from === from && r.to === to)) return doc;
  return { ...doc, relations: [...doc.relations, { from, to, label, origin: "user" }] };
}

export function updateRelation(doc: ConceptDoc, index: number, patch: Partial<Pick<ConceptDoc["relations"][number], "from" | "to" | "label">>): ConceptDoc {
  const next = { ...doc.relations[index], ...patch };
  if (!doc.relations[index] || next.from === next.to) return doc;
  return { ...doc, relations: doc.relations.map((r, i) => (i === index ? next : r)) };
}

/** Membalik arah panah hubungan. */
export function reverseRelation(doc: ConceptDoc, index: number): ConceptDoc {
  const r = doc.relations[index];
  return r ? updateRelation(doc, index, { from: r.to, to: r.from }) : doc;
}

export function removeRelation(doc: ConceptDoc, index: number): ConceptDoc {
  return { ...doc, relations: doc.relations.filter((_, i) => i !== index) };
}

/** Membuang semua posisi hasil digeser, kembali ke tata letak otomatis. */
export function clearPositions(doc: ConceptDoc): ConceptDoc {
  return {
    ...doc,
    concepts: doc.concepts.map(withoutPosition),
  };
}

/** Awan "Lain-lain" bawaan AI tetap boleh dipakai; id-nya dipertahankan. */
export const isOtherCloud = (id: string) => id === OTHER_CLOUD;

/** Mengganti teks yang bisa dibaca (judul awan, nama dan definisi konsep, label hubungan) lewat `fn`. */
export function mapConceptDocText(doc: ConceptDoc, fn: (text: string) => string): ConceptDoc {
  return {
    clouds: doc.clouds.map((c) => ({ ...c, judul: fn(c.judul) })),
    concepts: doc.concepts.map((c) => ({ ...c, nama: fn(c.nama), definisi: fn(c.definisi) })),
    relations: doc.relations.map((r) => ({ ...r, label: fn(r.label) })),
  };
}

/**
 * Peta konsep suntingan dalam bentuk peta ringkas summary (`layers.peta`), sebagai bahan penyatuan konsep brain
 * (bagian 35, potongan 5): hubungan memakai nama konsep, bukan kunci.
 */
export function conceptDocToPeta(doc: ConceptDoc): {
  konsep: Array<{ nama: string; definisi: string }>;
  hubungan: Array<{ dari: string; ke: string; label: string }>;
} {
  const nameOf = new Map(doc.concepts.map((c) => [c.key, c.nama]));
  return {
    konsep: doc.concepts.map((c) => ({ nama: c.nama, definisi: c.definisi })),
    hubungan: doc.relations.flatMap((r) => {
      const dari = nameOf.get(r.from);
      const ke = nameOf.get(r.to);
      return dari && ke ? [{ dari, ke, label: r.label }] : [];
    }),
  };
}
