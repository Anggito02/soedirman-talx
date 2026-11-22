import { z } from "zod";
import { readAsUser } from "@/lib/db/client";
import { HIT_END, HIT_START, toTsQuery } from "./query";

/**
 * Pencarian di dalam satu brain (docs/PLAN.md bagian 14, Fase 3 potongan ketiga): transkrip, judul rekaman, dan konsep
 * gabungan. Semua kueri atas nama pengguna, jadi Row Level Security menentukan apa yang bisa ditemukan.
 */

export const MAX_SEGMENTS = 30;
export const MAX_CONCEPTS = 10;
export const MAX_RECORDINGS = 10;

export interface SegmentHit {
  recordingId: string;
  title: string;
  seq: number;
  startMs: number;
  /** Potongan kalimat dengan penanda `HIT_START`/`HIT_END` di sekitar kata yang cocok. */
  snippet: string;
}

export interface BrainSearchResult {
  query: string;
  segments: SegmentHit[];
  concepts: Array<{ name: string; definition: string }>;
  recordings: Array<{ id: string; title: string }>;
}

const segmentRow = z.object({
  recording_id: z.string(),
  title: z.string(),
  seq: z.number(),
  start_ms: z.number(),
  snippet: z.string(),
});
const conceptRow = z.object({ name: z.string(), definition: z.string() });
const recordingRow = z.object({ id: z.string(), title: z.string() });

const HEADLINE = `StartSel=${HIT_START}, StopSel=${HIT_END}, MaxWords=28, MinWords=12, ShortWord=1, MaxFragments=1`;

export async function searchBrain(databaseUrl: string, userId: string, brainId: string, input: string): Promise<BrainSearchResult> {
  const tsquery = toTsQuery(input);
  if (!tsquery) return { query: input, segments: [], concepts: [], recordings: [] };

  const [segmentRows, conceptRows, recordingRows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      // Ekspresi to_tsvector harus sama dengan indeks transcript_segments_search_idx.
      (q) => q`with query as (select to_tsquery('simple', ${tsquery}) as tq)
               select s.recording_id, r.title, s.seq, s.start_ms,
                      ts_headline('simple', coalesce(s.edited_text, s.text), query.tq, ${HEADLINE}) as snippet
               from brain_recordings br
               join recordings r on r.id = br.recording_id
               join transcript_segments s on s.recording_id = br.recording_id
               cross join query
               where br.brain_id = ${brainId}
                 and to_tsvector('simple', coalesce(s.edited_text, s.text)) @@ query.tq
               order by ts_rank(to_tsvector('simple', coalesce(s.edited_text, s.text)), query.tq) desc,
                        r.recorded_at desc, s.seq
               limit ${MAX_SEGMENTS}`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (q) => q`select c.name, c.definition
               from concepts c
               where c.brain_id = ${brainId}
                 and to_tsvector('simple', c.name || ' ' || c.definition || ' ' || array_to_string(c.aliases, ' '))
                     @@ to_tsquery('simple', ${tsquery})
               order by c.name
               limit ${MAX_CONCEPTS}`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (q) => q`select r.id, r.title
               from brain_recordings br join recordings r on r.id = br.recording_id
               where br.brain_id = ${brainId}
                 and to_tsvector('simple', r.title) @@ to_tsquery('simple', ${tsquery})
               order by r.recorded_at desc
               limit ${MAX_RECORDINGS}`,
    ),
  ]);

  return {
    query: input,
    segments: z
      .array(segmentRow)
      .parse(segmentRows)
      .map((r) => ({ recordingId: r.recording_id, title: r.title, seq: r.seq, startMs: r.start_ms, snippet: r.snippet })),
    concepts: z.array(conceptRow).parse(conceptRows),
    recordings: z.array(recordingRow).parse(recordingRows),
  };
}
