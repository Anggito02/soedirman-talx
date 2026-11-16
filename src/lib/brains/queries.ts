import { z } from "zod";
import { readAsUser } from "@/lib/db/client";

/** Pembacaan brain untuk halaman (docs/PLAN.md bagian 5 dan 14, Fase 2). Tunduk pada Row Level Security. */

const typeSchema = z.enum(["main", "private", "collective"]);
export type BrainType = z.infer<typeof typeSchema>;

const brainRow = z.object({
  id: z.string(),
  type: typeSchema,
  name: z.string(),
  topic: z.string().nullable(),
  description: z.string().nullable(),
  recording_count: z.coerce.number(),
});

export interface BrainItem {
  id: string;
  type: BrainType;
  name: string;
  topic: string | null;
  description: string | null;
  recordingCount: number;
}

const toItem = (r: z.infer<typeof brainRow>): BrainItem => ({
  id: r.id,
  type: r.type,
  name: r.name,
  topic: r.topic,
  description: r.description,
  recordingCount: r.recording_count,
});

/** Semua brain milik pengguna: Main Brain lebih dulu, lalu yang terbaru. */
export async function listBrains(databaseUrl: string, userId: string): Promise<BrainItem[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select b.id, b.type, b.name, b.topic, b.description,
                        (select count(*) from brain_recordings br where br.brain_id = b.id) as recording_count
                 from brains b
                 order by (b.type = 'main') desc, b.created_at desc`,
  );
  return z.array(brainRow).parse(rows).map(toItem);
}

const memberRow = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(["uploading", "queued", "transcribing", "summarizing", "done", "failed"]),
  session_type: z.enum(["learning", "interview", "meeting", "other"]),
  duration_ms: z.number().nullable(),
  recorded_at: z.coerce.date(),
});

export interface BrainRecording {
  id: string;
  title: string;
  status: z.infer<typeof memberRow>["status"];
  sessionType: z.infer<typeof memberRow>["session_type"];
  durationMs: number | null;
  recordedAt: string;
}

export interface BrainDetail extends BrainItem {
  recordings: BrainRecording[];
}

/** Satu brain beserta rekaman di dalamnya, atau `null` bila tidak ada atau bukan milik pengguna. */
export async function getBrain(databaseUrl: string, userId: string, brainId: string): Promise<BrainDetail | null> {
  const [brainRows, recordingRows] = await Promise.all([
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select b.id, b.type, b.name, b.topic, b.description,
                          (select count(*) from brain_recordings br where br.brain_id = b.id) as recording_count
                   from brains b where b.id = ${brainId}`,
    ),
    readAsUser(
      databaseUrl,
      userId,
      (sql) => sql`select r.id, r.title, r.status, r.session_type, r.duration_ms, r.recorded_at
                   from brain_recordings br join recordings r on r.id = br.recording_id
                   where br.brain_id = ${brainId}
                   order by r.recorded_at desc`,
    ),
  ]);
  const row = brainRow.safeParse(brainRows[0]);
  if (!row.success) return null;
  return {
    ...toItem(row.data),
    recordings: z
      .array(memberRow)
      .parse(recordingRows)
      .map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        sessionType: r.session_type,
        durationMs: r.duration_ms,
        recordedAt: r.recorded_at.toISOString(),
      })),
  };
}

/** Brain mana saja yang memuat rekaman ini. */
export async function brainIdsOfRecording(databaseUrl: string, userId: string, recordingId: string): Promise<string[]> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select brain_id from brain_recordings where recording_id = ${recordingId}`,
  );
  return z
    .array(z.object({ brain_id: z.string() }))
    .parse(rows)
    .map((r) => r.brain_id);
}
