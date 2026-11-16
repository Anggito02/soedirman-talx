import { z } from "zod";
import { readAsUser } from "@/lib/db/client";

/** Penilaian pengguna atas summary sebuah rekaman atau brain. Tunduk pada Row Level Security. */

const feedbackRow = z.object({ rating: z.coerce.number(), note: z.string().nullable() });

export interface FeedbackInfo {
  rating: 1 | -1;
  note: string | null;
}

function toInfo(row: unknown): FeedbackInfo | null {
  const parsed = feedbackRow.safeParse(row);
  if (!parsed.success || (parsed.data.rating !== 1 && parsed.data.rating !== -1)) return null;
  return { rating: parsed.data.rating, note: parsed.data.note };
}

export async function getRecordingFeedback(databaseUrl: string, userId: string, recordingId: string): Promise<FeedbackInfo | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select rating, note from feedback where recording_id = ${recordingId} and owner_id = ${userId}`,
  );
  return toInfo(rows[0]);
}

export async function getBrainFeedback(databaseUrl: string, userId: string, brainId: string): Promise<FeedbackInfo | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`select rating, note from feedback where brain_id = ${brainId} and owner_id = ${userId}`,
  );
  return toInfo(rows[0]);
}
