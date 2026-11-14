import { neon } from "@neondatabase/serverless";
import { afterAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { brains, workspaceMembers, workspaces } from "@/lib/db/schema";

/** Pembuatan akun otomatis terhadap database sungguhan. Jalankan dengan `npm run test:db`. */
const url = process.env.DATABASE_URL ?? "";
const run = `boot-${Date.now()}`;
const citra = { id: `${run}-citra`, name: "Citra" };
const dedi = { id: `${run}-dedi`, name: "Dedi" };

describe.skipIf(!url)("ensureAccount", () => {
  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${citra.id}, ${dedi.id})`;
  });

  it("membuat profil, Main Brain, dan workspace dengan pengguna sebagai admin", async () => {
    const account = await ensureAccount(url, citra);
    expect(account.profile).toEqual({ id: citra.id, name: "Citra" });
    expect(account.mainBrain.name).toBe("Main Brain");
    expect(account.workspace.name).toBe("Workspace Citra");

    const members = await withUser(url, citra.id, (tx) => tx.select().from(workspaceMembers));
    expect(members).toMatchObject([{ userId: citra.id, role: "admin", workspaceId: account.workspace.id }]);
  });

  it("aman dipanggil berulang dan bersamaan tanpa membuat data ganda", async () => {
    const first = await ensureAccount(url, citra);
    const [a, b] = await Promise.all([ensureAccount(url, citra), ensureAccount(url, citra)]);
    expect(a).toEqual(first);
    expect(b).toEqual(first);

    const counts = await withUser(url, citra.id, async (tx) => ({
      brains: (await tx.select().from(brains)).length,
      workspaces: (await tx.select().from(workspaces)).length,
    }));
    expect(counts).toEqual({ brains: 1, workspaces: 1 });
  });

  it("akun baru yang dibuat bersamaan tetap hanya punya satu Main Brain", async () => {
    const results = await Promise.allSettled([ensureAccount(url, dedi), ensureAccount(url, dedi)]);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    const rows = await withUser(url, dedi.id, (tx) => tx.select().from(brains));
    expect(rows.filter((r) => r.type === "main")).toHaveLength(1);
  });

  it("pengguna lain tidak melihat workspace atau brain akun ini", async () => {
    const seen = await withUser(url, dedi.id, async (tx) => ({
      brains: await tx.select().from(brains),
      workspaces: await tx.select().from(workspaces),
    }));
    expect(seen.brains.every((r) => r.ownerId === dedi.id)).toBe(true);
    expect(seen.workspaces.every((r) => r.createdBy === dedi.id)).toBe(true);
  });
});
