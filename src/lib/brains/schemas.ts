import { z } from "zod";

const name = z.string().trim().min(1, "Isi nama brain.").max(60, "Nama brain paling panjang 60 huruf.");
const topic = z.string().trim().max(120, "Topik paling panjang 120 huruf.");
const description = z.string().trim().max(500, "Deskripsi paling panjang 500 huruf.");

/** Teks kosong berarti tidak diisi dan disimpan sebagai `null`. */
const blankToNull = (value: string | null | undefined) => value || null;

export const createBrainSchema = z
  .object({ name, topic: topic.nullish(), description: description.nullish() })
  .transform((v) => ({ name: v.name, topic: blankToNull(v.topic), description: blankToNull(v.description) }));

/** Hanya kolom yang dikirim yang diubah; mengirim teks kosong mengosongkan kolomnya. */
export const updateBrainSchema = z
  .object({ name: name.optional(), topic: topic.nullable().optional(), description: description.nullable().optional() })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Tidak ada yang diubah.")
  .transform((v) => ({
    ...(v.name !== undefined && { name: v.name }),
    ...(v.topic !== undefined && { topic: blankToNull(v.topic) }),
    ...(v.description !== undefined && { description: blankToNull(v.description) }),
  }));
