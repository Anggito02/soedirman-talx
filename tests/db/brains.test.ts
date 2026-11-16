import { neon } from "@neondatabase/serverless";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { brainRecordings, brains, recordings } from "@/lib/db/schema";

/**
 * Hak akses Private Brain (docs/PLAN.md bagian 6, aturan 2 dan 4; Fase 2) terhadap Neon sungguhan.
 * Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `brn-${Date.now()}`;
const dewi = { id: `${run}-dewi`, name: "Dewi" };
const eko = { id: `${run}-eko`, name: "Eko" };

describe.skipIf(!url)("Private Brain", () => {
  let dewiMain = "";
  let ekoMain = "";
  let privateId = "";
  let recordingId = "";

  beforeAll(async () => {
    dewiMain = (await ensureAccount(url, dewi)).mainBrain.id;
    ekoMain = (await ensureAccount(url, eko)).mainBrain.id;
    privateId = await withUser(url, dewi.id, async (tx) => {
      const [row] = await tx
        .insert(brains)
        .values({ type: "private", ownerId: dewi.id, name: "Riset Desa", topic: "Jalan desa" })
        .returning({ id: brains.id });
      return row.id;
    });
    recordingId = await withUser(url, dewi.id, async (tx) => {
      const [rec] = await tx
        .insert(recordings)
        .values({ ownerId: dewi.id, title: "Rapat dusun", source: "uploaded" })
        .returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId: dewiMain, recordingId: rec.id, addedBy: dewi.id });
      return rec.id;
    });
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${dewi.id}, ${eko.id})`;
  });

  it("pemilik menaruh dan mengeluarkan rekaman dari Private Brain miliknya", async () => {
    await withUser(url, dewi.id, (tx) =>
      tx.insert(brainRecordings).values({ brainId: privateId, recordingId, addedBy: dewi.id }),
    );
    const inside = await withUser(url, dewi.id, (tx) =>
      tx.select().from(brainRecordings).where(eq(brainRecordings.recordingId, recordingId)),
    );
    expect(inside.map((r) => r.brainId).sort()).toEqual([dewiMain, privateId].sort());

    await withUser(url, dewi.id, (tx) =>
      tx.delete(brainRecordings).where(and(eq(brainRecordings.brainId, privateId), eq(brainRecordings.recordingId, recordingId))),
    );
    const after = await withUser(url, dewi.id, (tx) =>
      tx.select().from(brainRecordings).where(eq(brainRecordings.recordingId, recordingId)),
    );
    expect(after.map((r) => r.brainId)).toEqual([dewiMain]);
  });

  it("orang lain tidak melihat, mengubah, atau menghapus Private Brain", async () => {
    const seen = await withUser(url, eko.id, (tx) => tx.select().from(brains).where(eq(brains.id, privateId)));
    expect(seen).toEqual([]);
    await withUser(url, eko.id, async (tx) => {
      await tx.update(brains).set({ name: "Diretas" }).where(eq(brains.id, privateId));
      await tx.delete(brains).where(eq(brains.id, privateId));
    });
    const [still] = await withUser(url, dewi.id, (tx) => tx.select().from(brains).where(eq(brains.id, privateId)));
    expect(still.name).toBe("Riset Desa");
  });

  it("rekaman tidak bisa ditaruh ke brain orang lain", async () => {
    const error = await withUser(url, dewi.id, (tx) =>
      tx.insert(brainRecordings).values({ brainId: ekoMain, recordingId, addedBy: dewi.id }),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    const message = [error, (error as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");
    expect(message).toMatch(/row-level security/);
  });

  it("Main Brain tidak bisa dihapus, Private Brain bisa", async () => {
    const mainDeleted = await withUser(url, dewi.id, (tx) =>
      tx.delete(brains).where(eq(brains.id, dewiMain)).returning({ id: brains.id }),
    );
    expect(mainDeleted).toEqual([]);

    const privateDeleted = await withUser(url, dewi.id, (tx) =>
      tx.delete(brains).where(eq(brains.id, privateId)).returning({ id: brains.id }),
    );
    expect(privateDeleted).toHaveLength(1);
    // Rekamannya tetap ada di Main Brain.
    const [rec] = await withUser(url, dewi.id, (tx) => tx.select().from(recordings).where(eq(recordings.id, recordingId)));
    expect(rec.title).toBe("Rapat dusun");
  });
});
