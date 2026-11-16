import { z } from "zod";

const term = z.string().trim().min(1, "Isi istilahnya.").max(80, "Istilah paling panjang 80 huruf.");
const alias = z.string().trim().min(1).max(80, "Ejaan lain paling panjang 80 huruf.");
const meaning = z.string().trim().max(200, "Arti paling panjang 200 huruf.");
const language = z.string().trim().max(10);

/** Teks kosong berarti tidak diisi dan disimpan sebagai `null`. */
const blankToNull = (value: string | null | undefined) => value || null;

/** Ejaan lain tanpa duplikat (tanpa membedakan huruf besar) dan tanpa istilahnya sendiri. */
function cleanAliases(aliases: string[] | undefined, termValue: string | undefined): string[] {
  const seen = new Set<string>(termValue ? [termValue.toLowerCase()] : []);
  return (aliases ?? []).filter((a) => {
    const key = a.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const createTermSchema = z
  .object({ term, aliases: z.array(alias).max(10, "Ejaan lain paling banyak 10.").optional(), meaning: meaning.nullish(), language: language.nullish() })
  .transform((v) => ({
    term: v.term,
    aliases: cleanAliases(v.aliases, v.term),
    meaning: blankToNull(v.meaning),
    language: blankToNull(v.language),
  }));

export const updateTermSchema = z
  .object({
    term: term.optional(),
    aliases: z.array(alias).max(10, "Ejaan lain paling banyak 10.").optional(),
    meaning: meaning.nullable().optional(),
    language: language.nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Tidak ada yang diubah.")
  .transform((v) => ({
    ...(v.term !== undefined && { term: v.term }),
    ...(v.aliases !== undefined && { aliases: cleanAliases(v.aliases, v.term) }),
    ...(v.meaning !== undefined && { meaning: blankToNull(v.meaning) }),
    ...(v.language !== undefined && { language: blankToNull(v.language) }),
  }));

export const correctSegmentSchema = z.object({ text: z.string().trim().min(1, "Teks tidak boleh kosong.").max(4000, "Teks terlalu panjang.") });
