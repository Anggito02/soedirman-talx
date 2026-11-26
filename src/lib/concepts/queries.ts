import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import type { RecordingMap } from "@/lib/recordings/recording-map";
import { buildBrainMap } from "./brain-map";

/**
 * Peta gabungan sebuah brain dari tabel konsep (docs/PLAN.md bagian 8 tahap 5), dikelompokkan dalam awan
 * (bagian 33, potongan 2). Tunduk pada Row Level Security.
 */

/** Batas pengaman ukuran peta; awan yang bisa ditutup menjaga peta tetap terbaca. */
export const GRAPH_MAX_CONCEPTS = 400;
const GRAPH_MAX_RELATIONS = 1500;

const conceptRow = z.object({
  id: z.string(),
  name: z.string(),
  definition: z.string(),
  recordings: z.coerce.number(),
});
const relationRow = z.object({ from_concept: z.string(), to_concept: z.string(), label: z.string(), support: z.coerce.number() });
const countRow = z.object({ n: z.coerce.number() });

export interface BrainGraph {
  map: RecordingMap;
  /** Jumlah seluruh konsep gabungan di brain ini. */
  totalConcepts: number;
}

/** `null` bila brain belum punya konsep gabungan. */
export async function getBrainGraph(databaseUrl: string, userId: string, brainId: string, otherTitle: string): Promise<BrainGraph | null> {
  const [conceptRows, relationRows, countRows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select c.id, c.name, c.definition,
                          (select count(*) from concept_recordings cr where cr.concept_id = c.id) as recordings
                   from concepts c where c.brain_id = ${brainId}
                   order by recordings desc, lower(c.name), c.id
                   limit ${GRAPH_MAX_CONCEPTS}`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select from_concept, to_concept, label, support from relations where brain_id = ${brainId}
                   order by support desc, from_concept, to_concept, label limit ${GRAPH_MAX_RELATIONS}`,
    ),
    readAsUser(databaseUrl, userId, (sql) => sql`select count(*) as n from concepts where brain_id = ${brainId}`),
  ]);
  const concepts = z.array(conceptRow).parse(conceptRows);
  if (concepts.length === 0) return null;
  const map = buildBrainMap({
    concepts,
    relations: z
      .array(relationRow)
      .parse(relationRows)
      .map((r) => ({ from: r.from_concept, to: r.to_concept, label: r.label, support: r.support })),
    otherTitle,
  });
  return { map, totalConcepts: countRow.parse(countRows[0]).n };
}
