import { z } from "zod";

/**
 * Bentuk respons API link berbagi (docs/PLAN.md bagian 27), dipakai bersama server dan panel Bagikan. Klien
 * memvalidasi respons dengan skema ini, bukan sekadar menganggap bentuknya benar.
 */

export const shareLinkItemSchema = z.object({
  id: z.string(),
  brainId: z.string().nullable(),
  brainName: z.string().nullable(),
  anonymized: z.boolean(),
  expiresAt: z.string(),
  createdAt: z.string(),
  viewCount: z.number(),
  /** Dibuat pengguna yang sedang melihat. */
  mine: z.boolean(),
});
export type ShareLinkItem = z.infer<typeof shareLinkItemSchema>;

export const shareLinkListSchema = z.array(shareLinkItemSchema);

/** Respons membuat link. Token hanya dikirim sekali, di respons ini. */
export const createdShareLinkSchema = z.object({ id: z.string(), token: z.string(), expiresAt: z.string() });
export type CreatedShareLink = z.infer<typeof createdShareLinkSchema>;

/** Badan respons galat (`jsonError`). */
export const apiErrorSchema = z.object({ error: z.string() });
