import { z } from "zod";
import { readAsUser } from "@/lib/db/client";

/** Kamus istilah untuk halaman brain dan alur pemrosesan. Tunduk pada Row Level Security. */

const termRow = z.object({
  id: z.string(),
  term: z.string(),
  aliases: z.array(z.string()),
  meaning: z.string().nullable(),
  language: z.string().nullable(),
});

export interface GlossaryItem {
  id: string;
  term: string;
  aliases: string[];
  meaning: string | null;
  language: string | null;
}

export async function listGlossary(databaseUrl: string, userId: string, brainId: string): Promise<GlossaryItem[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select id, term, aliases, meaning, language from glossary_terms
                 where brain_id = ${brainId} order by lower(term)`,
  );
  return z.array(termRow).parse(rows);
}
