import { z } from "zod";
import { readAsUser } from "@/lib/db/client";

/** Peta gabungan sebuah brain dari tabel konsep (docs/PLAN.md bagian 8 tahap 5). Tunduk pada Row Level Security. */

/** Batas konsep di peta supaya tetap terbaca, sama dengan batas peta tingkat brain. */
export const GRAPH_MAX_CONCEPTS = 15;

const conceptRow = z.object({
  id: z.string(),
  name: z.string(),
  definition: z.string(),
  recordings: z.coerce.number(),
  degree: z.coerce.number(),
});
const relationRow = z.object({ from_concept: z.string(), to_concept: z.string(), label: z.string() });
const countRow = z.object({ n: z.coerce.number() });

export interface BrainGraph {
  peta: {
    konsep: Array<{ nama: string; definisi: string }>;
    hubungan: Array<{ dari: string; ke: string; label: string }>;
  };
  /** Jumlah seluruh konsep gabungan di brain ini (peta hanya menampilkan yang paling sering disebut). */
  totalConcepts: number;
}

/** `null` bila brain belum punya konsep gabungan. */
export async function getBrainGraph(databaseUrl: string, userId: string, brainId: string): Promise<BrainGraph | null> {
  const [conceptRows, relationRows, countRows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select c.id, c.name, c.definition,
                          (select count(*) from concept_recordings cr where cr.concept_id = c.id) as recordings,
                          (select count(*) from relations r where r.from_concept = c.id or r.to_concept = c.id) as degree
                   from concepts c where c.brain_id = ${brainId}
                   order by recordings desc, degree desc, lower(c.name)
                   limit ${GRAPH_MAX_CONCEPTS}`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select from_concept, to_concept, label from relations where brain_id = ${brainId}
                   order by support desc limit 300`,
    ),
    readAsUser(databaseUrl, userId, (sql) => sql`select count(*) as n from concepts where brain_id = ${brainId}`),
  ]);
  const top = z.array(conceptRow).parse(conceptRows);
  if (top.length === 0) return null;
  const nameOf = new Map(top.map((c) => [c.id, c.name]));
  const hubungan = z
    .array(relationRow)
    .parse(relationRows)
    .flatMap((r) => {
      const dari = nameOf.get(r.from_concept);
      const ke = nameOf.get(r.to_concept);
      return dari && ke ? [{ dari, ke, label: r.label }] : [];
    });
  return {
    peta: { konsep: top.map((c) => ({ nama: c.name, definisi: c.definition })), hubungan },
    totalConcepts: countRow.parse(countRows[0]).n,
  };
}
