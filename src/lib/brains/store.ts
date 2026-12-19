import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { withUser } from "@/lib/db/client";
import { brainInvites, brainMembers, brainRecordings, brains } from "@/lib/db/schema";
import type { SummaryPrefs } from "@/lib/prefs/schemas";
import type { createBrainSchema, inviteRoleSchema, memberRoleSchema, updateBrainSchema } from "./schemas";

/** Kueri tulis brain, anggota, undangan, dan isinya, atas nama pengguna. Hak aksesnya ditegakkan Row Level Security. */

export async function insertBrain(
  databaseUrl: string,
  userId: string,
  workspaceId: string | null,
  input: z.output<typeof createBrainSchema>,
): Promise<string> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(brains)
      .values({ ownerId: userId, workspaceId, ...input })
      .returning({ id: brains.id }),
  );
  return row.id;
}

export async function updateBrain(
  databaseUrl: string,
  userId: string,
  brainId: string,
  patch: z.output<typeof updateBrainSchema>,
): Promise<boolean> {
  const updated = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(brains)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(brains.id, brainId))
      .returning({ id: brains.id }),
  );
  return updated.length > 0;
}

/** `false` bila brain tidak ada, bukan miliknya, atau Main Brain. */
export async function deleteBrain(databaseUrl: string, userId: string, brainId: string): Promise<boolean> {
  const deleted = await withUser(databaseUrl, userId, (tx) =>
    tx
      .delete(brains)
      .where(and(eq(brains.id, brainId), ne(brains.type, "main")))
      .returning({ id: brains.id }),
  );
  return deleted.length > 0;
}

/** Hanya Main Brain yang menyimpan preferensi summary. */
export async function savePrefs(databaseUrl: string, userId: string, brainId: string, prefs: SummaryPrefs): Promise<boolean> {
  const updated = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(brains)
      .set({ summaryPrefs: prefs, updatedAt: new Date() })
      .where(and(eq(brains.id, brainId), eq(brains.type, "main")))
      .returning({ id: brains.id }),
  );
  return updated.length > 0;
}

/** Ditolak database bila pengguna bukan pemilik Collective Brain itu. */
export async function insertInvite(
  databaseUrl: string,
  userId: string,
  input: { brainId: string; tokenHash: string; role: z.output<typeof inviteRoleSchema>["role"]; expiresAt: Date },
): Promise<string> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(brainInvites)
      .values({ ...input, createdBy: userId })
      .returning({ id: brainInvites.id }),
  );
  return row.id;
}

export async function revokeInvite(databaseUrl: string, userId: string, brainId: string, inviteId: string): Promise<boolean> {
  const revoked = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(brainInvites)
      .set({ revokedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(brainInvites.id, inviteId), eq(brainInvites.brainId, brainId), isNull(brainInvites.revokedAt)))
      .returning({ id: brainInvites.id }),
  );
  return revoked.length > 0;
}

/**
 * Menerima undangan lewat fungsi database, karena calon anggota belum bisa membaca brain-nya. Melempar galat bila
 * undangan tidak berlaku. @returns id brain.
 */
export async function acceptInvite(databaseUrl: string, userId: string, token: string): Promise<string> {
  const result = await withUser(databaseUrl, userId, (tx) => tx.execute(sql`select accept_brain_invite(${token}) as brain_id`));
  return z.object({ brain_id: z.string() }).parse(result.rows[0]).brain_id;
}

export async function setMemberRole(
  databaseUrl: string,
  userId: string,
  brainId: string,
  memberId: string,
  role: z.output<typeof memberRoleSchema>["role"],
): Promise<boolean> {
  const updated = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(brainMembers)
      .set({ role, updatedAt: new Date() })
      .where(and(eq(brainMembers.brainId, brainId), eq(brainMembers.userId, memberId)))
      .returning({ userId: brainMembers.userId }),
  );
  return updated.length > 0;
}

export async function removeMember(databaseUrl: string, userId: string, brainId: string, memberId: string): Promise<boolean> {
  const removed = await withUser(databaseUrl, userId, (tx) =>
    tx
      .delete(brainMembers)
      .where(and(eq(brainMembers.brainId, brainId), eq(brainMembers.userId, memberId)))
      .returning({ userId: brainMembers.userId }),
  );
  return removed.length > 0;
}

/** Memasukkan rekaman ke brain; `false` bila sudah ada di sana. Ditolak database bila brain atau rekamannya tidak boleh. */
export async function addRecording(databaseUrl: string, userId: string, brainId: string, recordingId: string): Promise<boolean> {
  const added = await withUser(databaseUrl, userId, (tx) =>
    tx
      .insert(brainRecordings)
      .values({ brainId, recordingId, addedBy: userId })
      .onConflictDoNothing()
      .returning({ brainId: brainRecordings.brainId }),
  );
  return added.length > 0;
}

/** Mengeluarkan rekaman beserta turunannya di brain itu (aturan 5) lewat fungsi database. `false` bila tidak berhak. */
export async function removeRecording(databaseUrl: string, userId: string, brainId: string, recordingId: string): Promise<boolean> {
  const result = await withUser(databaseUrl, userId, (tx) =>
    tx.execute(sql`select remove_recording_from_brain(${recordingId}, ${brainId}) as ok`),
  );
  return z.object({ ok: z.boolean() }).safeParse(result.rows[0]).data?.ok ?? false;
}
