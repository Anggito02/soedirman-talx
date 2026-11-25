import { z } from "zod";

/**
 * Bentuk respons API link berbagi (docs/PLAN.md bagian 27 dan 31), dipakai bersama server, modal Bagikan, dan halaman
 * Kelola Link. Klien memvalidasi respons dengan skema ini, bukan sekadar menganggap bentuknya benar.
 */

export const shareLinkItemSchema = z.object({
  id: z.string(),
  brainId: z.string().nullable(),
  brainName: z.string().nullable(),
  anonymized: z.boolean(),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  viewCount: z.number().int().nonnegative(),
  /** Dibuat pengguna yang sedang melihat. */
  mine: z.boolean(),
  /** Nama pembuat bila bukan pengguna yang sedang melihat. */
  creatorName: z.string().nullable(),
  /** Tokennya tersimpan terenkripsi, jadi link bisa disalin lagi (bagian 31). */
  copyable: z.boolean(),
});
export type ShareLinkItem = z.infer<typeof shareLinkItemSchema>;

export const shareLinkListSchema = z.array(shareLinkItemSchema);

/** Respons membuat link. */
export const createdShareLinkSchema = z.object({ id: z.string(), token: z.string(), expiresAt: z.iso.datetime() });
export type CreatedShareLink = z.infer<typeof createdShareLinkSchema>;

/** Respons mengambil token link yang sudah ada, untuk disalin lagi. */
export const shareTokenSchema = z.object({ token: z.string() });

/** Badan respons galat (`jsonError`). */
export const apiErrorSchema = z.object({ error: z.string() });

/** Alamat publik link berbagi untuk penerima. */
export function shareUrl(origin: string, token: string): string {
  return `${origin}/bagikan/${token}`;
}
