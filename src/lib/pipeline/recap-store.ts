import { eq } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { recaps } from "@/lib/db/schema";
import { speakerSummarySchema, summarySchema, type RecapScript, type SummaryLayers } from "./schemas";
import type { SessionType } from "./prompts";

/** Akses database untuk rekap suara (docs/PLAN.md bagian 20), atas nama pemilik rekaman. */

export interface RecapSource {
  title: string;
  sessionType: SessionType;
  durationMs: number | null;
  layers: SummaryLayers;
  summaryAt: string;
  speakers: Array<{ speaker: number; name: string | null; pokok: string[] }>;
}

const sourceRow = z.object({
  title: z.string(),
  session_type: z.enum(["learning", "interview", "meeting", "other"]),
  duration_ms: z.number().nullable(),
  layers: z.unknown(),
  summary_at: z.coerce.date(),
});
const speakerRow = z.object({ speaker: z.number(), name: z.string().nullable(), summary: z.unknown() });

/** Summary Main Brain dan pokok tiap pembicara; `null` bila summary belum ada. */
export async function loadRecapSource(databaseUrl: string, ownerId: string, recordingId: string): Promise<RecapSource | null> {
  const [rows, speakerRows] = await Promise.all([
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select r.title, r.session_type, r.duration_ms, s.layers, s.created_at as summary_at
                   from recordings r
                   join summaries s on s.recording_id = r.id
                   join brains b on b.id = s.brain_id and b.type = 'main'
                   where r.id = ${recordingId} limit 1`,
    ),
    readAsUser(
      databaseUrl,
      ownerId,
      (sql) => sql`select speaker, name, summary from recording_speakers
                   where recording_id = ${recordingId} order by speaker`,
    ),
  ]);
  if (!rows[0]) return null;
  const row = sourceRow.parse(rows[0]);
  return {
    title: row.title,
    sessionType: row.session_type,
    durationMs: row.duration_ms,
    layers: summarySchema.parse(row.layers),
    summaryAt: row.summary_at.toISOString(),
    speakers: z
      .array(speakerRow)
      .parse(speakerRows)
      .map((s) => ({
        speaker: s.speaker,
        name: s.name,
        pokok: (speakerSummarySchema.safeParse(s.summary).data?.pokok ?? []).map((p) => p.teks),
      })),
  };
}

export async function updateRecap(
  databaseUrl: string,
  ownerId: string,
  recordingId: string,
  patch: Partial<{
    status: "processing" | "done" | "failed";
    script: RecapScript | null;
    r2Key: string | null;
    sizeBytes: number | null;
    durationMs: number | null;
    voice: string | null;
    error: string | null;
    summaryAt: Date | null;
  }>,
): Promise<void> {
  await withUser(databaseUrl, ownerId, (tx) => tx.update(recaps).set(patch).where(eq(recaps.recordingId, recordingId)));
}
