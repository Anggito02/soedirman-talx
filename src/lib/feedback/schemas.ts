import { z } from "zod";

/** Penilaian summary: 1 berarti berguna, -1 berarti kurang. Catatan boleh kosong. */
export const feedbackSchema = z
  .object({
    rating: z.union([z.literal(1), z.literal(-1)]),
    note: z.string().trim().max(500, "Catatan paling panjang 500 huruf.").nullish(),
  })
  .transform((v) => ({ rating: v.rating, note: v.note || null }));
