import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "@/lib/db/client";
import { brains, profiles } from "@/lib/db/schema";

/**
 * Tes hak akses terhadap database sungguhan (docs/PLAN.md bagian 6, aturan 2).
 * Jalankan dengan `npm run test:db`. Dilewati bila DATABASE_URL tidak ada.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `rls-${Date.now()}`;
const alice = `${run}-alice`;
const budi = `${run}-budi`;

describe.skipIf(!url)("Row Level Security", () => {
  beforeAll(async () => {
    for (const id of [alice, budi]) {
      await withUser(url, id, (tx) => tx.insert(profiles).values({ id, name: id }));
    }
    await withUser(url, alice, (tx) =>
      tx.insert(brains).values([
        { type: "main", ownerId: alice, name: "Main Brain Alice" },
        { type: "private", ownerId: alice, name: "Riset Desa" },
      ]),
    );
  });

  afterAll(async () => {
    // Dibersihkan sebagai pemilik database; brain ikut terhapus lewat cascade.
    const sql = neon(url);
    await sql`delete from profiles where id in (${alice}, ${budi})`;
  });

  it("pemilik melihat brain miliknya", async () => {
    const rows = await withUser(url, alice, (tx) => tx.select().from(brains));
    expect(rows).toHaveLength(2);
  });

  it("pengguna lain tidak melihat brain orang lain", async () => {
    const rows = await withUser(url, budi, (tx) => tx.select().from(brains));
    expect(rows).toHaveLength(0);
  });

  it("pengguna lain tidak melihat profil orang lain", async () => {
    const rows = await withUser(url, budi, (tx) => tx.select().from(profiles));
    expect(rows.map((r) => r.id)).toEqual([budi]);
  });

  it("pengguna tidak bisa membuat brain atas nama orang lain", async () => {
    await expect(
      withUser(url, budi, (tx) => tx.insert(brains).values({ type: "private", ownerId: alice, name: "Susupan" })),
    ).rejects.toThrow();
  });

  it("pengguna lain tidak bisa mengubah atau menghapus brain orang lain", async () => {
    await withUser(url, budi, async (tx) => {
      await tx.update(brains).set({ name: "Diretas" }).where(eq(brains.ownerId, alice));
      await tx.delete(brains).where(eq(brains.ownerId, alice));
    });
    const rows = await withUser(url, alice, (tx) => tx.select().from(brains));
    expect(rows.map((r) => r.name).sort()).toEqual(["Main Brain Alice", "Riset Desa"]);
  });

  it("satu pengguna hanya boleh punya satu Main Brain", async () => {
    await expect(
      withUser(url, alice, (tx) => tx.insert(brains).values({ type: "main", ownerId: alice, name: "Main kedua" })),
    ).rejects.toThrow();
  });
});
