/**
 * Logika murni penggabungan konsep lintas rekaman dalam satu brain (docs/PLAN.md bagian 8 tahap 5).
 * Akses database ada di ./store.ts; langkah alurnya di src/lib/pipeline/brain.ts.
 */

/** Kemiripan kosinus minimal untuk langsung disatukan tanpa bertanya ke AI. Perkiraan awal; perlu dikalibrasi. */
export const MERGE_THRESHOLD = 0.92;
/** Di antara ambang ini dan `MERGE_THRESHOLD`, AI diminta memastikan apakah dua konsep sama. */
export const CONFIRM_THRESHOLD = 0.82;

export type MatchDecision = "merge" | "confirm" | "new";

export function decide(similarity: number | null): MatchDecision {
  if (similarity === null) return "new";
  if (similarity >= MERGE_THRESHOLD) return "merge";
  if (similarity >= CONFIRM_THRESHOLD) return "confirm";
  return "new";
}

/**
 * Sinyal tetangga (docs/PLAN.md bagian 33, potongan 2): dua konsep yang tersambung ke konsep-konsep yang sama lebih
 * mungkin gagasan yang sama. Sinyal ini hanya menaikkan pasangan sedikit di bawah ambang konfirmasi untuk ditanyakan
 * ke AI; tidak pernah menyatukan tanpa konfirmasi, sesuai aturan "bila ragu, anggap berbeda".
 */
export const NEIGHBOR_CONFIRM_THRESHOLD = 0.78;
/** Jumlah tetangga bersama yang dianggap sinyal. */
export const SHARED_NEIGHBORS = 2;

export function decideWithNeighbors(similarity: number | null, shared: number): MatchDecision {
  const base = decide(similarity);
  if (base === "new" && similarity !== null && similarity >= NEIGHBOR_CONFIRM_THRESHOLD && shared >= SHARED_NEIGHBORS) return "confirm";
  return base;
}

/** Tetangga tiap konsep (kunci nama) menurut hubungan di peta rekaman-rekaman. */
export function neighborKeys(maps: RecordingMap[]): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  const add = (a: string, b: string) => {
    if (!a || !b || a === b) return;
    const set = result.get(a) ?? new Set<string>();
    set.add(b);
    result.set(a, set);
  };
  for (const map of maps) {
    for (const h of map.hubungan) {
      const a = conceptKey(h.dari);
      const b = conceptKey(h.ke);
      add(a, b);
      add(b, a);
    }
  }
  return result;
}

/** Jumlah tetangga bersama; tetangga yang adalah salah satu dari kedua konsep itu sendiri tidak dihitung. */
export function sharedNeighbors(a: ReadonlySet<string> | undefined, b: ReadonlySet<string> | undefined, exclude: readonly string[] = []): number {
  if (!a || !b) return 0;
  let n = 0;
  for (const key of a) if (b.has(key) && !exclude.includes(key)) n++;
  return n;
}

/** Kunci pembanding nama: huruf kecil, spasi dirapikan, tanda baca di tepi dibuang. */
export function conceptKey(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .trim();
}

export interface RecordingMap {
  recordingId: string;
  konsep: Array<{ nama: string; definisi: string }>;
  hubungan: Array<{ dari: string; ke: string; label: string }>;
}

export interface Candidate {
  key: string;
  /** Nama pertama yang muncul, dipakai bila konsep ini menjadi konsep baru. */
  name: string;
  definition: string;
  recordingIds: string[];
}

/** Label pembicara bukan konsep. */
const SPEAKER_LABEL = /^pembicara \d+$/;

/** Mengumpulkan konsep dari peta semua rekaman, menyatukan yang namanya sama persis (menurut `conceptKey`). */
export function collectCandidates(maps: RecordingMap[]): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const map of maps) {
    for (const k of map.konsep) {
      const key = conceptKey(k.nama);
      if (!key || SPEAKER_LABEL.test(key)) continue;
      const found = byKey.get(key);
      if (found) {
        if (!found.recordingIds.includes(map.recordingId)) found.recordingIds.push(map.recordingId);
        if (!found.definition && k.definisi) found.definition = k.definisi.trim();
      } else {
        byKey.set(key, { key, name: k.nama.trim(), definition: (k.definisi ?? "").trim(), recordingIds: [map.recordingId] });
      }
    }
  }
  return [...byKey.values()];
}

export interface MergedRelation {
  from: string;
  to: string;
  label: string;
  support: number;
}

/**
 * Hubungan gabungan: ujung-ujungnya dipetakan ke id konsep lewat `conceptOf` (kunci nama → id). Hubungan ke
 * konsep yang tidak dikenal atau ke dirinya sendiri dibuang; yang sama (ujung dan label) dihitung sekali per rekaman.
 */
export function mergeRelations(maps: RecordingMap[], conceptOf: ReadonlyMap<string, string>): MergedRelation[] {
  const merged = new Map<string, MergedRelation & { recordings: Set<string> }>();
  for (const map of maps) {
    for (const h of map.hubungan) {
      const from = conceptOf.get(conceptKey(h.dari));
      const to = conceptOf.get(conceptKey(h.ke));
      const label = h.label.trim();
      if (!from || !to || from === to || !label) continue;
      const key = `${from}|${to}|${label.toLowerCase()}`;
      const found = merged.get(key);
      if (found) found.recordings.add(map.recordingId);
      else merged.set(key, { from, to, label, support: 0, recordings: new Set([map.recordingId]) });
    }
  }
  return [...merged.values()].map(({ recordings, ...r }) => ({ ...r, support: recordings.size }));
}

/** Teks yang diberi embedding: nama dan definisi, supaya konsep dengan nama mirip tetapi arti berbeda terpisah. */
export function embeddingText(c: { name: string; definition: string }): string {
  return c.definition ? `${c.name}: ${c.definition}` : c.name;
}

/** Kemiripan kosinus dua vektor; 0 bila salah satunya nol atau panjangnya berbeda. */
export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** Format vektor untuk parameter pgvector. */
export function toVectorLiteral(values: number[]): string {
  return `[${values.join(",")}]`;
}

/**
 * Konsep ekstraksi per rekaman yang ikut bahan penyatuan brain (docs/PLAN.md bagian 33, perbaikan release-gate).
 * Tanpa batas, rekaman 3 jam memberi sekitar 430 konsep dan panggilan embedding serta konfirmasi bisa melampaui batas
 * 50 permintaan keluar per Worker.
 */
export const MAX_EXTRACTED_CONCEPTS = 10;

/**
 * Bahan satu rekaman: peta ringkasnya, ditambah konsep ekstraksi yang paling banyak disebut (jumlah segmen sumber,
 * paling banyak `limit`, yang belum ada di peta ringkas) dan hubungan ekstraksi di antara konsep yang terpilih.
 */
export function brainMaterial(
  recordingId: string,
  peta: { konsep: RecordingMap["konsep"]; hubungan: RecordingMap["hubungan"] },
  parts: ReadonlyArray<{
    konsep: Array<{ nama: string; definisi: string; sumber: number[] }>;
    hubungan: Array<{ dari: string; ke: string; label: string }>;
  }>,
  limit = MAX_EXTRACTED_CONCEPTS,
): RecordingMap {
  const fromPeta = new Set(peta.konsep.map((k) => conceptKey(k.nama)));
  const found = new Map<string, { nama: string; definisi: string; seqs: Set<number>; order: number }>();
  for (const part of parts) {
    for (const k of part.konsep) {
      const key = conceptKey(k.nama);
      if (!key || SPEAKER_LABEL.test(key) || fromPeta.has(key)) continue;
      const entry = found.get(key) ?? { nama: k.nama.trim(), definisi: k.definisi.trim(), seqs: new Set<number>(), order: found.size };
      for (const s of k.sumber) entry.seqs.add(s);
      if (!entry.definisi && k.definisi.trim()) entry.definisi = k.definisi.trim();
      found.set(key, entry);
    }
  }
  const extra = [...found.entries()].sort(([, a], [, b]) => b.seqs.size - a.seqs.size || a.order - b.order).slice(0, Math.max(0, limit));
  const kept = new Set([...fromPeta, ...extra.map(([key]) => key)]);
  return {
    recordingId,
    konsep: [...peta.konsep, ...extra.map(([, e]) => ({ nama: e.nama, definisi: e.definisi }))],
    hubungan: [
      ...peta.hubungan,
      ...parts.flatMap((p) => p.hubungan).filter((h) => kept.has(conceptKey(h.dari)) && kept.has(conceptKey(h.ke))),
    ],
  };
}
