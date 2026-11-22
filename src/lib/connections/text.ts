import type { Extraction } from "@/lib/pipeline/schemas";

/**
 * Bahan netral untuk embedding sebuah rekaman (docs/PLAN.md bagian 14, Fase 3 potongan kedua): judul rekaman, judul
 * bagian, poin kunci, dan nama konsep hasil ekstraksi. Tidak memakai summary, yang disesuaikan dengan Main Brain
 * pemiliknya. Dipotong supaya muat dalam satu masukan model embedding.
 */

export const MAX_EMBEDDING_TEXT = 2000;
/** Poin yang dikirim ke pemeriksaan AI. */
export const MAX_POINTS = 12;

export function recordingEmbeddingText(title: string, parts: Extraction[]): string {
  const lines = [title.trim()];
  for (const part of parts) {
    lines.push(part.judul);
    for (const p of part.poinKunci) lines.push(p.teks);
    if (part.konsep.length > 0) lines.push(part.konsep.map((k) => k.nama).join(", "));
  }
  const text = lines.filter(Boolean).join("\n");
  return text.length > MAX_EMBEDDING_TEXT ? text.slice(0, MAX_EMBEDDING_TEXT) : text;
}

/** Poin kunci rekaman untuk pemeriksaan AI, diambil merata dari semua bagian. */
export function recordingPoints(parts: Extraction[]): string[] {
  const perPart = parts.map((p) => p.poinKunci.map((k) => k.teks));
  const points: string[] = [];
  for (let i = 0; points.length < MAX_POINTS && perPart.some((list) => i < list.length); i++) {
    for (const list of perPart) {
      if (i < list.length && points.length < MAX_POINTS) points.push(list[i]);
    }
  }
  return points;
}
