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

const statusRow = z.object({
  status: z.enum(["processing", "done", "failed"]),
  error: z.string().nullable(),
  duration_ms: z.number().nullable(),
});

/** Status rekap untuk dipantau halaman rekaman; `null` bila belum pernah dibuat. */
export async function readRecapStatus(databaseUrl: string, userId: string, recordingId: string) {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select status, error, duration_ms from recaps where recording_id = ${recordingId}`,
  );
  const row = z.array(statusRow).parse(rows)[0];
  return row ? { status: row.status, error: row.error, durationMs: row.duration_ms } : null;
}

/** Berkas rekap yang sudah jadi. Baris rekap hanya terlihat oleh pemilik rekamannya (Row Level Security). */
export async function readRecapFile(
  databaseUrl: string,
  userId: string,
  recordingId: string,
): Promise<{ key: string; size: number; title: string } | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select c.r2_key as key, c.size_bytes as size, r.title
                 from recaps c join recordings r on r.id = c.recording_id
                 where c.recording_id = ${recordingId} and c.status = 'done' and c.r2_key is not null`,
  );
  return z.array(z.object({ key: z.string(), size: z.coerce.number(), title: z.string() })).parse(rows)[0] ?? null;
}

/** Rekap yang "sedang dibuat" selama ini dianggap macet dan boleh dimulai ulang. */
const STALE_MS = 20 * 60_000;

const readinessRow = z.object({
  recording_status: z.string(),
  has_summary: z.boolean(),
  recap_status: z.string().nullable(),
  recap_updated_at: z.coerce.date().nullable(),
});

/** Apakah rekap boleh dibuat sekarang oleh pemilik rekaman. */
export async function recapReadiness(
  databaseUrl: string,
  userId: string,
  recordingId: string,
): Promise<"ready" | "not-found" | "no-summary" | "busy"> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select r.status as recording_status,
                        exists (select 1 from summaries s where s.recording_id = r.id) as has_summary,
                        c.status as recap_status, c.updated_at as recap_updated_at
                 from recordings r left join recaps c on c.recording_id = r.id
                 where r.id = ${recordingId} and r.owner_id = ${userId}`,
  );
  const row = z.array(readinessRow).parse(rows)[0];
  if (!row) return "not-found";
  if (row.recording_status !== "done" || !row.has_summary) return "no-summary";
  const busy =
    row.recap_status === "processing" && row.recap_updated_at !== null && Date.now() - row.recap_updated_at.getTime() < STALE_MS;
  return busy ? "busy" : "ready";
}

export async function markRecapProcessing(databaseUrl: string, userId: string, recordingId: string): Promise<void> {
  await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(recaps)
      .values({ recordingId, status: "processing" })
      .onConflictDoUpdate({ target: recaps.recordingId, set: { status: "processing", error: null } }),
  );
}
