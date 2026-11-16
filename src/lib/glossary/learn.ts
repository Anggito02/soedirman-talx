export interface LearnedTerm {
  /** Ejaan yang benar (hasil koreksi pengguna). */
  term: string;
  /** Ejaan keliru yang digantikannya. */
  alias: string;
}

const strip = (word: string) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * Istilah yang bisa dipelajari dari koreksi pengguna (docs/PLAN.md bagian 10): hanya bila kalimat sebelum dan
 * sesudahnya sama panjang (jumlah kata), supaya tiap kata yang berubah jelas pasangannya. Perubahan besar,
 * kata pendek, dan angka tidak dipelajari karena lebih sering penyuntingan biasa daripada salah dengar.
 */
export function learnFromCorrection(original: string, corrected: string): LearnedTerm[] {
  const before = original.split(/\s+/).filter(Boolean);
  const after = corrected.split(/\s+/).filter(Boolean);
  if (before.length === 0 || before.length !== after.length) return [];
  const learned: LearnedTerm[] = [];
  for (let i = 0; i < before.length; i++) {
    const alias = strip(before[i]);
    const term = strip(after[i]);
    if (!alias || !term || alias.toLowerCase() === term.toLowerCase()) continue;
    if (term.length < 3 || alias.length < 2 || /^\p{N}+$/u.test(term)) continue;
    learned.push({ term, alias });
  }
  // Terlalu banyak kata berubah berarti kalimat ditulis ulang, bukan koreksi salah dengar.
  return learned.length > 0 && learned.length <= 3 ? learned : [];
}
