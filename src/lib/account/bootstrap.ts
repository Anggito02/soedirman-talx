import { and, eq } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { brains, profiles, workspaceMembers, workspaces } from "@/lib/db/schema";

export interface Account {
  profile: { id: string; name: string };
  mainBrain: { id: string; name: string };
  workspace: { id: string; name: string };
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
