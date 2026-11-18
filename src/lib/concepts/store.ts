import { sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type UserTransaction } from "@/lib/db/client";
import {
  collectCandidates,
  conceptKey,
  cosine,
  decide,
  embeddingText,
  mergeRelations,
  toVectorLiteral,
  type Candidate,
  type RecordingMap,
} from "./merge";

/**
 * Penggabungan konsep sebuah brain ke tabel `concepts`, `concept_recordings`, dan `relations` (docs/PLAN.md
 * bagian 8 tahap 5). Panggilan AI (embedding dan konfirmasi) disuntikkan supaya bisa diuji tanpa penyedia.
 * Semua akses database lewat `withUser`, jadi Row Level Security berlaku. Jumlah perjalanan ke database dijaga
 * tetap kecil: satu baca, satu pencarian tetangga terdekat untuk semua konsep baru, dan satu transaksi tulis.
 */

export interface ConceptRef {
  name: string;
  definition: string;
}

export interface MergeDeps {
  embed(texts: string[]): Promise<number[][]>;
  /** Untuk tiap pasangan: apakah keduanya gagasan yang sama. Panjang hasil sama dengan panjang masukan. */
  confirm(pairs: Array<{ a: ConceptRef; b: ConceptRef }>): Promise<boolean[]>;
}

export interface MergeResult {
  concepts: number;
  created: number;
  merged: number;
  confirmed: number;
  relations: number;
}

const EMBED_BATCH = 50;

const knownRow = z.object({ id: z.string(), name: z.string(), aliases: z.array(z.string()) });
const nearestRow = z.object({
  idx: z.coerce.number(),
  id: z.string(),
  name: z.string(),
  definition: z.string(),
  sim: z.coerce.number(),
});

/** Sasaran penyatuan: konsep yang sudah tersimpan, atau konsep baru dari putaran ini (indeks ke `fresh`). */
type Target = { kind: "stored"; id: string; ref: ConceptRef } | { kind: "fresh"; index: number; ref: ConceptRef };

export async function mergeBrainConcepts(
  databaseUrl: string,
  ownerId: string,
  brainId: string,
  maps: RecordingMap[],
  deps: MergeDeps,
): Promise<MergeResult> {
  const candidates = collectCandidates(maps);

  // Nama dan ejaan lain konsep yang sudah ada dikenali tanpa embedding.
  const known = await withUser(databaseUrl, ownerId, async (tx) => {
    const result = await tx.execute(sql`select id, name, aliases from concepts where brain_id = ${brainId}`);
    return z.array(knownRow).parse(result.rows);
  });
  const storedOf = new Map<string, string>();
  for (const k of known) {
    storedOf.set(conceptKey(k.name), k.id);
    for (const a of k.aliases) storedOf.set(conceptKey(a), k.id);
  }

  const unknown = candidates.filter((c) => !storedOf.has(c.key));
  const vectors: number[][] = [];
  for (let i = 0; i < unknown.length; i += EMBED_BATCH) {
    vectors.push(...(await deps.embed(unknown.slice(i, i + EMBED_BATCH).map(embeddingText))));
  }

  // Tetangga terdekat di antara konsep tersimpan, untuk semua konsep baru sekaligus.
  const nearestStored = new Map<number, z.infer<typeof nearestRow>>();
  if (unknown.length > 0) {
    const literals = sql.join(
      vectors.map((v) => sql`${toVectorLiteral(v)}`),
      sql`, `,
    );
    const rows = await withUser(databaseUrl, ownerId, async (tx) => {
      const result = await tx.execute(sql`
        with q as (
          select ord::int as idx, v::vector as v
          from unnest(array[${literals}]::text[]) with ordinality as t(v, ord)
        )
        select q.idx, n.id, n.name, n.definition, n.sim
        from q cross join lateral (
          select id, name, definition, 1 - (embedding <=> q.v) as sim
          from concepts
          where brain_id = ${brainId} and embedding is not null
          order by embedding <=> q.v
          limit 1
        ) n`);
      return z.array(nearestRow).parse(result.rows);
    });
    for (const row of rows) nearestStored.set(row.idx - 1, row);
  }

  // Konsep baru dari putaran ini; kandidat berikutnya juga dibandingkan dengan mereka.
  const fresh: Array<{ candidate: Candidate; vector: number[]; aliases: string[] }> = [];
  const aliasAdds = new Map<string, string[]>();
  const assignment = new Map<string, Target>();
  const pending: Array<{ index: number; target: Target }> = [];
  let merged = 0;
  let confirmed = 0;

  const best = (index: number): { target: Target; sim: number } | null => {
    let result: { target: Target; sim: number } | null = null;
    const stored = nearestStored.get(index);
    if (stored) {
      result = { target: { kind: "stored", id: stored.id, ref: { name: stored.name, definition: stored.definition } }, sim: stored.sim };
    }
    for (const [i, f] of fresh.entries()) {
      const sim = cosine(vectors[index], f.vector);
      if (!result || sim > result.sim) {
        result = { target: { kind: "fresh", index: i, ref: { name: f.candidate.name, definition: f.candidate.definition } }, sim };
      }
    }
    return result;
  };

  const mergeInto = (candidate: Candidate, target: Target) => {
    assignment.set(candidate.key, target);
    if (target.kind === "stored") aliasAdds.set(target.id, [...(aliasAdds.get(target.id) ?? []), candidate.name]);
    else fresh[target.index].aliases.push(candidate.name);
  };

  for (const [index, candidate] of unknown.entries()) {
    const match = best(index);
    const decision = decide(match?.sim ?? null);
    if (decision === "merge" && match) {
      mergeInto(candidate, match.target);
      merged++;
    } else if (decision === "confirm" && match) {
      pending.push({ index, target: match.target });
    } else {
      fresh.push({ candidate, vector: vectors[index], aliases: [] });
      assignment.set(candidate.key, { kind: "fresh", index: fresh.length - 1, ref: candidate });
    }
  }

  if (pending.length > 0) {
    const answers = await deps.confirm(
      pending.map((p) => ({ a: { name: unknown[p.index].name, definition: unknown[p.index].definition }, b: p.target.ref })),
    );
    for (const [i, p] of pending.entries()) {
      const candidate = unknown[p.index];
      if (answers[i]) {
        mergeInto(candidate, p.target);
        confirmed++;
      } else {
        fresh.push({ candidate, vector: vectors[p.index], aliases: [] });
        assignment.set(candidate.key, { kind: "fresh", index: fresh.length - 1, ref: candidate });
      }
    }
  }

  // Satu transaksi tulis: konsep baru, ejaan lain, keterkaitan rekaman, hubungan, lalu pembersihan.
  const outcome = await withUser(databaseUrl, ownerId, async (tx) => {
    const freshIds: string[] = [];
    for (const f of fresh) {
      // Aman diulang: konsep bernama sama di brain ini dipakai ulang.
      const result = await tx.execute(sql`
        insert into concepts (brain_id, name, definition, aliases, embedding)
        values (${brainId}, ${f.candidate.name}, ${f.candidate.definition},
                ${f.aliases.length > 0 ? sql`array[${sql.join(f.aliases.map((a) => sql`${a}`), sql`, `)}]::text[]` : sql`'{}'::text[]`},
                ${toVectorLiteral(f.vector)}::vector)
        on conflict (brain_id, lower(name)) do update set updated_at = now()
        returning id`);
      freshIds.push(z.object({ id: z.string() }).parse(result.rows[0]).id);
    }
    for (const [conceptId, aliases] of aliasAdds) {
      for (const alias of aliases) {
        await tx.execute(sql`
          update concepts
          set aliases = case
                when lower(name) = lower(${alias}) or exists (select 1 from unnest(aliases) a where lower(a) = lower(${alias}))
                  then aliases
                else (aliases || array[${alias}]::text[])[1:20]
              end,
              updated_at = now()
          where id = ${conceptId}`);
      }
    }

    const conceptOf = new Map(storedOf);
    for (const [key, target] of assignment) conceptOf.set(key, target.kind === "stored" ? target.id : freshIds[target.index]);

    const links = new Set<string>();
    for (const c of candidates) {
      const id = conceptOf.get(c.key);
      if (id) for (const r of c.recordingIds) links.add(`${id}|${r}`);
    }
    await tx.execute(sql`
      delete from concept_recordings where concept_id in (select id from concepts where brain_id = ${brainId})`);
    for (const link of links) {
      const [conceptId, recordingId] = link.split("|");
      await tx.execute(sql`
        insert into concept_recordings (concept_id, recording_id) values (${conceptId}, ${recordingId})
        on conflict do nothing`);
    }

    const rels = mergeRelations(maps, conceptOf);
    await tx.execute(sql`delete from relations where brain_id = ${brainId}`);
    for (const r of rels) {
      await tx.execute(sql`
        insert into relations (brain_id, from_concept, to_concept, label, support)
        values (${brainId}, ${r.from}, ${r.to}, ${r.label}, ${r.support})
        on conflict do nothing`);
    }
    // Konsep yang tidak lagi disebut rekaman mana pun dihapus.
    await tx.execute(sql`
      delete from concepts c where c.brain_id = ${brainId}
        and not exists (select 1 from concept_recordings cr where cr.concept_id = c.id)`);
    const count = await tx.execute(sql`select count(*)::int as n from concepts where brain_id = ${brainId}`);
    return { total: Number((count.rows[0] as { n?: unknown } | undefined)?.n ?? 0), relations: rels.length };
  });

  return { concepts: outcome.total, created: fresh.length, merged, confirmed, relations: outcome.relations };
}

/** Menghapus konsep milik pengguna yang tidak lagi disebut rekaman mana pun (mis. setelah rekaman dihapus). */
export async function pruneOrphanConcepts(tx: UserTransaction): Promise<void> {
  await tx.execute(sql`
    delete from concepts c
    where not exists (select 1 from concept_recordings cr where cr.concept_id = c.id)`);
}
