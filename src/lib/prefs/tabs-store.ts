import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";
import { readTabPrefs, type OptionalTab, type TabPrefs } from "./tabs";

/** Tab halaman rekaman pilihan pengguna (docs/PLAN.md bagian 40). Hanya untuk kode server. */
export async function readRecordingTabs(databaseUrl: string, userId: string): Promise<TabPrefs> {
  const rows = await readAsUser(databaseUrl, userId, (q) => q`select recording_tabs from profiles where id = ${userId}`);
  return readTabPrefs(z.array(z.object({ recording_tabs: z.unknown() })).parse(rows)[0]?.recording_tabs);
}

/** Menyimpan sebagian pilihan; tab yang tidak dikirim tetap seperti sebelumnya. */
export async function saveRecordingTabs(
  databaseUrl: string,
  userId: string,
  patch: Partial<Record<OptionalTab, boolean>>,
): Promise<TabPrefs> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(profiles)
      .set({ recordingTabs: sql`${profiles.recordingTabs} || ${JSON.stringify(patch)}::jsonb` })
      .where(eq(profiles.id, userId))
      .returning({ recordingTabs: profiles.recordingTabs }),
  );
  return readTabPrefs(row?.recordingTabs);
}
