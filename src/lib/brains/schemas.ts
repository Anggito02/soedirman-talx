import { z } from "zod";

const name = z.string().trim().min(1, "Isi nama brain.").max(60, "Nama brain paling panjang 60 huruf.");
const topic = z.string().trim().max(120, "Topik paling panjang 120 huruf.");
const description = z.string().trim().max(500, "Deskripsi paling panjang 500 huruf.");

/** Teks kosong berarti tidak diisi dan disimpan sebagai `null`. */
const blankToNull = (value: string | null | undefined) => value || null;

export const createBrainSchema = z
  .object({
    name,
    topic: topic.nullish(),
    description: description.nullish(),
    /** Private Brain hanya untuk pemiliknya; Collective Brain dipakai bersama anggota (Fase 3). */
    type: z.enum(["private", "collective"]).default("private"),
  })
  .transform((v) => ({ type: v.type, name: v.name, topic: blankToNull(v.topic), description: blankToNull(v.description) }));

/** Peran yang bisa diberikan lewat undangan; `owner` hanya lewat pengubahan peran oleh pemilik. */
export const inviteRoleSchema = z.object({ role: z.enum(["editor", "viewer"]) });
export const memberRoleSchema = z.object({ role: z.enum(["owner", "editor", "viewer"]) });
export const acceptInviteSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Tautan undangan tidak valid.") });

/** Hanya kolom yang dikirim yang diubah; mengirim teks kosong mengosongkan kolomnya. */
export const updateBrainSchema = z
  .object({ name: name.optional(), topic: topic.nullable().optional(), description: description.nullable().optional() })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Tidak ada yang diubah.")
  .transform((v) => ({
    ...(v.name !== undefined && { name: v.name }),
    ...(v.topic !== undefined && { topic: blankToNull(v.topic) }),
    ...(v.description !== undefined && { description: blankToNull(v.description) }),
  }));
