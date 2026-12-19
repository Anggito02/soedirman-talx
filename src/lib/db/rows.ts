import type { z } from "zod";

/**
 * Baris pertama hasil kueri, atau `null` bila tidak ada baris. Baris yang bentuknya tidak sesuai skema melempar galat:
 * itu kesalahan kode, dan tidak boleh tampil sebagai "tidak ditemukan".
 */
export function firstRow<T extends z.ZodType>(schema: T, rows: readonly unknown[]): z.infer<T> | null {
  return rows.length === 0 ? null : schema.parse(rows[0]);
}
