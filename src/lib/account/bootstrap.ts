import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { readAsUser, withUser } from "@/lib/db/client";
import { brains, profiles, workspaceMembers, workspaces } from "@/lib/db/schema";

export interface Account {
  profile: { id: string; name: string };
  mainBrain: { id: string; name: string };
  workspace: { id: string; name: string };
}

const accountRowSchema = z.object({
  profile_id: z.string(),
  profile_name: z.string(),
  brain_id: z.string().nullable(),
  brain_name: z.string().nullable(),
  workspace_id: z.string().nullable(),
  workspace_name: z.string().nullable(),
});

/**
 * Membaca akun yang sudah ada dalam satu permintaan ke database. Mengembalikan `null` bila
 * profil, Main Brain, atau workspace belum ada; pemanggil lalu memakai `ensureAccount`.
 */
export async function readAccount(databaseUrl: string, userId: string): Promise<Account | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (sql) => sql`
      select p.id as profile_id, p.name as profile_name,
             b.id as brain_id, b.name as brain_name,
             w.id as workspace_id, w.name as workspace_name
      from profiles p
      left join brains b on b.owner_id = p.id and b.type = 'main'
      left join lateral (
        select ws.id, ws.name
        from workspace_members m
        join workspaces ws on ws.id = m.workspace_id
        where m.user_id = p.id
        order by m.created_at
        limit 1
      ) w on true
      where p.id = ${userId}`,
  );
  const row = rows[0] === undefined ? null : accountRowSchema.parse(rows[0]);
  if (!row || !row.brain_id || !row.brain_name || !row.workspace_id || !row.workspace_name) return null;
  return {
    profile: { id: row.profile_id, name: row.profile_name },
    mainBrain: { id: row.brain_id, name: row.brain_name },
    workspace: { id: row.workspace_id, name: row.workspace_name },
  };
}

/** Akun pengguna: dibaca cepat bila sudah ada, dibuat bila ini kunjungan pertamanya. */
export async function getAccount(databaseUrl: string, user: { id: string; name: string }): Promise<Account> {
  return (await readAccount(databaseUrl, user.id)) ?? ensureAccount(databaseUrl, user);
}

/**
 * Menyiapkan data dasar pengguna saat pertama masuk: profil, satu Main Brain, dan satu
 * workspace dengan dirinya sebagai admin. Aman dipanggil berulang; panggilan berikutnya
 * hanya membaca.
 *
 * Bergabung ke workspace tim lewat undangan dibuat di Fase 3 (docs/PLAN.md bagian 14).
 */
export async function ensureAccount(databaseUrl: string, user: { id: string; name: string }): Promise<Account> {
  return withUser(databaseUrl, user.id, async (tx) => {
    // Satu pembuatan akun per pengguna pada satu waktu: permintaan kedua (mis. tab lain) menunggu di
    // sini sampai yang pertama selesai, lalu hanya membaca, sehingga tidak ada workspace ganda.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`ensure-account:${user.id}`}, 0))`);
    await tx.insert(profiles).values({ id: user.id, name: user.name }).onConflictDoNothing();
    const [profile] = await tx.select().from(profiles).where(eq(profiles.id, user.id));

    // Indeks unik `brains_one_main_per_owner` menjamin tidak ada Main Brain kedua
    // walaupun dua permintaan pertama datang bersamaan.
    await tx.insert(brains).values({ type: "main", ownerId: user.id, name: "Main Brain" }).onConflictDoNothing();
    const [mainBrain] = await tx
      .select()
      .from(brains)
      .where(and(eq(brains.ownerId, user.id), eq(brains.type, "main")));

    let [workspace] = await tx
      .select({ id: workspaces.id, name: workspaces.name })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, user.id))
      .orderBy(workspaceMembers.createdAt)
      .limit(1);
    if (!workspace) {
      [workspace] = await tx
        .insert(workspaces)
        .values({ name: `Workspace ${profile.name}`, createdBy: user.id })
        .returning({ id: workspaces.id, name: workspaces.name });
      await tx.insert(workspaceMembers).values({ workspaceId: workspace.id, userId: user.id, role: "admin" });
    }

    return {
      profile: { id: profile.id, name: profile.name },
      mainBrain: { id: mainBrain.id, name: mainBrain.name },
      workspace,
    };
  });
}

/**
 * Menyimpan bahasa akun dalam satu UPDATE: pilihan baru menimpa; tanpa pilihan, bahasa di profil dipertahankan dan
 * bahasa perangkat hanya mengisi bila profil belum punya. Dua perangkat yang menyimpan bersamaan tidak saling menimpa
 * diam-diam. @returns bahasa yang tersimpan di profil.
 */
export async function saveLocale(databaseUrl: string, userId: string, chosen: string | undefined, device: string): Promise<string | null> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(profiles)
      .set({ locale: chosen ?? sql`coalesce(${profiles.locale}, ${device})` })
      .where(eq(profiles.id, userId))
      .returning({ locale: profiles.locale }),
  );
  return row?.locale ?? null;
}
