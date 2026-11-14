import { neon } from "@neondatabase/serverless";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { ensureAccount, getAccount, readAccount } from "@/lib/account/bootstrap";
import { readAsUser, withUser } from "@/lib/db/client";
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

  it("akun baru yang dibuat bersamaan berhasil dan hanya punya satu Main Brain dan satu workspace", async () => {
    const results = await Promise.all([ensureAccount(url, dedi), ensureAccount(url, dedi), ensureAccount(url, dedi)]);
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
    const counts = await withUser(url, dedi.id, async (tx) => ({
      main: (await tx.select().from(brains)).filter((r) => r.type === "main").length,
      workspaces: (await tx.select().from(workspaces)).length,
    }));
    expect(counts).toEqual({ main: 1, workspaces: 1 });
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

describe.skipIf(!url)("readAccount", () => {
  const eka = { id: `${run}-eka`, name: "Eka" };
  const fajar = { id: `${run}-fajar`, name: "Fajar" };

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${eka.id}, ${fajar.id})`;
  });

  it("mengembalikan null untuk pengguna yang belum punya akun", async () => {
    expect(await readAccount(url, eka.id)).toBeNull();
  });

  it("mengembalikan akun yang sama dengan ensureAccount dalam satu permintaan", async () => {
    const created = await ensureAccount(url, eka);
    expect(await readAccount(url, eka.id)).toEqual(created);
    expect(await getAccount(url, eka)).toEqual(created);
  });

  it("tetap tunduk pada Row Level Security: data pengguna lain tidak terlihat", async () => {
    await ensureAccount(url, fajar);
    const owners = z.array(z.object({ owner_id: z.string() }));
    const ids = z.array(z.object({ id: z.string() }));
    const brainRows = owners.parse(await readAsUser(url, eka.id, (sql) => sql`select owner_id from brains`));
    const profileRows = ids.parse(await readAsUser(url, eka.id, (sql) => sql`select id from profiles`));
    const fajarBrains = owners.parse(await readAsUser(url, fajar.id, (sql) => sql`select owner_id from brains`));
    expect(brainRows.map((r) => r.owner_id)).toEqual([eka.id]);
    expect(profileRows.map((r) => r.id)).toEqual([eka.id]);
    expect(fajarBrains.map((r) => r.owner_id)).toEqual([fajar.id]);
  });

  it("menolak menulis karena transaksinya hanya-baca", async () => {
    await expect(
      readAsUser(url, eka.id, (sql) => sql`update profiles set name = 'Diubah' where id = ${eka.id}`),
    ).rejects.toThrow(/read-only/);
  });
});
