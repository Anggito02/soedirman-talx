import { sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type UserTransaction } from "@/lib/db/client";
import {
  collectCandidates,
  conceptKey,
  cosine,
  decideWithNeighbors,
  embeddingText,
  mergeRelations,
  neighborKeys,
  sharedNeighbors,
  toVectorLiteral,
  type Candidate,
  type RecordingMap,
} from "./merge";

/**
 * Penggabungan konsep sebuah brain ke tabel `concepts`, `concept_recordings`, dan `relations` (docs/PLAN.md
 * bagian 8 tahap 5). Panggilan AI (embedding dan konfirmasi) disuntikkan supaya bisa diuji tanpa penyedia.
 * Semua akses database lewat `withUser`, jadi Row Level Security berlaku. Jumlah perjalanan ke database dijaga
 * tetap kecil: satu baca, satu pencarian tetangga terdekat untuk semua konsep baru, dan satu transaksi tulis yang
 * menulis per kelompok.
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
/** Pasangan per panggilan konfirmasi AI; lebih banyak dari ini membuat balasan berisiko terpotong. */
export const CONFIRM_BATCH = 20;
/**
 * Kelompok konfirmasi paling banyak per penyatuan. Tiap kelompok satu panggilan model teks; DeepSeek dihitung dalam
 * batas 50 permintaan keluar per pemanggilan Worker (docs/PLAN.md bagian 37). Pasangan ragu selebihnya dianggap berbeda.
 */
export const MAX_CONFIRM_GROUPS = 8;
/** Hubungan tersimpan yang dibaca untuk sinyal tetangga, yang paling sering disebut lebih dulu. */
const MAX_STORED_RELATIONS = 2000;
const WRITE_BATCH = 50;
const MAX_ALIASES = 20;

const countRow = z.object({ n: z.coerce.number() });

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

  // Nama dan ejaan lain konsep yang sudah ada dikenali tanpa embedding; hubungan tersimpan untuk sinyal tetangga.
  const { known, storedRelations } = await withUser(databaseUrl, ownerId, async (tx) => {
    const result = await tx.execute(sql`select id, name, aliases from concepts where brain_id = ${brainId}`);
    // Hubungan terkuat saja: sinyal tetangga tidak butuh semuanya, dan bacaannya tetap kecil untuk brain besar.
    const rels = await tx.execute(sql`
      select from_concept, to_concept from relations where brain_id = ${brainId}
      order by support desc, from_concept, to_concept limit ${MAX_STORED_RELATIONS}`);
    return {
      known: z.array(knownRow).parse(result.rows),
      storedRelations: z.array(z.object({ from_concept: z.string(), to_concept: z.string() })).parse(rels.rows),
    };
  });
  const storedOf = new Map<string, string>();
  for (const k of known) {
    storedOf.set(conceptKey(k.name), k.id);
    for (const a of k.aliases) storedOf.set(conceptKey(a), k.id);
  }

  // Tetangga konsep tersimpan, sebagai kunci nama dan ejaan lain tetangganya.
  const keysOfStored = new Map(known.map((k) => [k.id, [k.name, ...k.aliases].map(conceptKey)]));
  const storedNeighbors = new Map<string, Set<string>>();
  for (const r of storedRelations) {
    for (const [a, b] of [
      [r.from_concept, r.to_concept],
      [r.to_concept, r.from_concept],
    ]) {
      const set = storedNeighbors.get(a) ?? new Set<string>();
      for (const key of keysOfStored.get(b) ?? []) set.add(key);
      storedNeighbors.set(a, set);
    }
  }
  const candidateNeighbors = neighborKeys(maps);

  const unknown = candidates.filter((c) => !storedOf.has(c.key));
  const vectors: number[][] = [];
  for (let i = 0; i < unknown.length; i += EMBED_BATCH) {
    vectors.push(...(await deps.embed(unknown.slice(i, i + EMBED_BATCH).map(embeddingText))));
  }

  // Tetangga terdekat di antara konsep tersimpan brain ini, untuk semua konsep baru sekaligus. Jaraknya dihitung
  // persis terhadap konsep brain ini (CTE `materialized` tidak bisa memakai indeks HNSW). Indeks HNSW mencakup semua
  // brain dan menyaring brain setelah mengambil kandidat, sehingga bisa tidak menemukan apa pun saat database berisi
  // banyak brain. Konsep per brain hanya ratusan, jadi hitungan persis tetap murah.
  const nearestStored = new Map<number, z.infer<typeof nearestRow>>();
  if (unknown.length > 0 && known.length > 0) {
    const literals = sql.join(
      vectors.map((v) => sql`${toVectorLiteral(v)}`),
      sql`, `,
    );
    const rows = await withUser(databaseUrl, ownerId, async (tx) => {
      const result = await tx.execute(sql`
        with q as (
          select ord::int as idx, v::vector as v
          from unnest(array[${literals}]::text[]) with ordinality as t(v, ord)
        ), b as materialized (
          select id, name, definition, embedding from concepts
          where brain_id = ${brainId} and embedding is not null
        )
        select q.idx, n.id, n.name, n.definition, n.sim
        from q cross join lateral (
          select id, name, definition, 1 - (embedding <=> q.v) as sim
          from b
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

  const sharedWith = (candidate: Candidate, target: Target) => {
    const mine = candidateNeighbors.get(candidate.key);
    if (target.kind === "stored") {
      return sharedNeighbors(mine, storedNeighbors.get(target.id), [candidate.key, ...(keysOfStored.get(target.id) ?? [])]);
    }
    const other = fresh[target.index].candidate;
    return sharedNeighbors(mine, candidateNeighbors.get(other.key), [candidate.key, other.key]);
  };

  for (const [index, candidate] of unknown.entries()) {
    const match = best(index);
    const decision = decideWithNeighbors(match?.sim ?? null, match ? sharedWith(candidate, match.target) : 0);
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
    // Per kelompok kecil supaya balasan AI tidak terpotong; kelompok berjalan bersamaan.
    const groups: Array<typeof pending> = [];
    const asked = pending.slice(0, CONFIRM_BATCH * MAX_CONFIRM_GROUPS);
    for (let i = 0; i < asked.length; i += CONFIRM_BATCH) groups.push(asked.slice(i, i + CONFIRM_BATCH));
    const answers = (
      await Promise.all(
        groups.map((group) =>
          deps.confirm(group.map((p) => ({ a: { name: unknown[p.index].name, definition: unknown[p.index].definition }, b: p.target.ref }))),
        ),
      )
    ).flat();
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

  // Ejaan lain baru untuk konsep tersimpan, dihitung dari bacaan awal: tanpa duplikat (tanpa beda huruf besar),
  // paling banyak MAX_ALIASES.
  const knownById = new Map(known.map((k) => [k.id, k]));
  const aliasUpdates: Array<{ id: string; aliases: string[] }> = [];
  for (const [conceptId, adds] of aliasAdds) {
    const stored = knownById.get(conceptId);
    if (!stored) continue;
    const seen = new Set([stored.name, ...stored.aliases].map((a) => a.toLowerCase()));
    const aliases = [...stored.aliases];
    for (const alias of adds) {
      if (seen.has(alias.toLowerCase())) continue;
      seen.add(alias.toLowerCase());
      aliases.push(alias);
    }
    if (aliases.length > stored.aliases.length) aliasUpdates.push({ id: conceptId, aliases: aliases.slice(0, MAX_ALIASES) });
  }

  // Satu transaksi tulis: konsep baru, ejaan lain, keterkaitan rekaman, hubungan, lalu pembersihan. Tiap jenis
  // ditulis per kelompok (jsonb_to_recordset), bukan satu pernyataan per baris.
  const outcome = await withUser(databaseUrl, ownerId, async (tx) => {
    const freshIds: string[] = [];
    for (let start = 0; start < fresh.length; start += WRITE_BATCH) {
      const group = fresh.slice(start, start + WRITE_BATCH).map((f, i) => ({
        ord: i,
        name: f.candidate.name,
        definition: f.candidate.definition,
        aliases: f.aliases.slice(0, MAX_ALIASES),
        embedding: toVectorLiteral(f.vector),
      }));
      // Aman diulang: konsep bernama sama di brain ini dipakai ulang.
      const result = await tx.execute(sql`
        with input as (
          select * from jsonb_to_recordset(${JSON.stringify(group)}::jsonb)
            as x(ord int, name text, definition text, aliases jsonb, embedding text)
        ), ins as (
          insert into concepts (brain_id, name, definition, aliases, embedding)
          select ${brainId}, name, definition,
                 array(select jsonb_array_elements_text(aliases)), embedding::vector
          from input
          on conflict (brain_id, lower(name)) do update set updated_at = now()
          returning id, lower(name) as k
        )
        select input.ord, ins.id from input join ins on ins.k = lower(input.name) order by input.ord`);
      const ids = z.array(z.object({ ord: z.coerce.number(), id: z.string() })).parse(result.rows);
      if (ids.length !== group.length) throw new Error("Jumlah konsep tersimpan tidak sesuai.");
      freshIds.push(...ids.map((r) => r.id));
    }
    for (let start = 0; start < aliasUpdates.length; start += WRITE_BATCH) {
      const group = aliasUpdates.slice(start, start + WRITE_BATCH);
      await tx.execute(sql`
        update concepts c
        set aliases = array(select jsonb_array_elements_text(x.aliases)), updated_at = now()
        from jsonb_to_recordset(${JSON.stringify(group)}::jsonb) as x(id uuid, aliases jsonb)
        where c.id = x.id and c.brain_id = ${brainId}`);
    }

    const conceptOf = new Map(storedOf);
    for (const [key, target] of assignment) conceptOf.set(key, target.kind === "stored" ? target.id : freshIds[target.index]);

    const recordingsOf = new Map<string, Set<string>>();
    for (const c of candidates) {
      const id = conceptOf.get(c.key);
      if (!id) continue;
      const set = recordingsOf.get(id) ?? new Set<string>();
      for (const r of c.recordingIds) set.add(r);
      recordingsOf.set(id, set);
    }
    const links = [...recordingsOf].flatMap(([concept_id, recs]) => [...recs].map((recording_id) => ({ concept_id, recording_id })));
    await tx.execute(sql`
      delete from concept_recordings where concept_id in (select id from concepts where brain_id = ${brainId})`);
    for (let start = 0; start < links.length; start += WRITE_BATCH * 4) {
      await tx.execute(sql`
        insert into concept_recordings (concept_id, recording_id)
        select concept_id, recording_id
        from jsonb_to_recordset(${JSON.stringify(links.slice(start, start + WRITE_BATCH * 4))}::jsonb)
          as x(concept_id uuid, recording_id uuid)
        on conflict do nothing`);
    }

    const rels = mergeRelations(maps, conceptOf);
    await tx.execute(sql`delete from relations where brain_id = ${brainId}`);
    for (let start = 0; start < rels.length; start += WRITE_BATCH * 4) {
      const group = rels.slice(start, start + WRITE_BATCH * 4).map((r) => ({ from_concept: r.from, to_concept: r.to, label: r.label, support: r.support }));
      await tx.execute(sql`
        insert into relations (brain_id, from_concept, to_concept, label, support)
        select ${brainId}, from_concept, to_concept, label, support
        from jsonb_to_recordset(${JSON.stringify(group)}::jsonb)
          as x(from_concept uuid, to_concept uuid, label text, support int)
        on conflict do nothing`);
    }
    // Konsep yang tidak lagi disebut rekaman mana pun dihapus.
    await tx.execute(sql`
      delete from concepts c where c.brain_id = ${brainId}
        and not exists (select 1 from concept_recordings cr where cr.concept_id = c.id)`);
    const count = await tx.execute(sql`select count(*)::int as n from concepts where brain_id = ${brainId}`);
    return { total: countRow.parse(count.rows[0]).n, relations: rels.length };
  });

  return { concepts: outcome.total, created: fresh.length, merged, confirmed, relations: outcome.relations };
}

/** Menghapus konsep milik pengguna yang tidak lagi disebut rekaman mana pun (mis. setelah rekaman dihapus). */
export async function pruneOrphanConcepts(tx: UserTransaction): Promise<void> {
  await tx.execute(sql`
    delete from concepts c
    where not exists (select 1 from concept_recordings cr where cr.concept_id = c.id)`);
}
