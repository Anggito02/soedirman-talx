import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { profiles, recordings } from "@/lib/db/schema";
import { readAutoSummary, requestSummary, saveAutoSummary, undoQueued } from "@/lib/recordings/summary-request";

/**
 * Summary lewat tombol (docs/PLAN.md bagian 29) terhadap Neon sungguhan: pengaturan "Buat summary otomatis" di profil,
 * dan tombol "Buat summary" yang hanya memindahkan rekaman "Transkrip siap" milik pemanggilnya.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `sumreq-${Date.now()}`;
const sari = { id: `${run}-sari`, name: "Sari" };
const tono = { id: `${run}-tono`, name: "Tono" };

async function newRecording(status: "transcribed" | "done", summaryRequestedAt: Date | null = null) {
  return withUser(url, sari.id, async (tx) => {
    const [rec] = await tx
      .insert(recordings)
      .values({ ownerId: sari.id, title: "Rapat RT", source: "uploaded", sessionType: "other", status, summaryRequestedAt })
      .returning({ id: recordings.id });
    return rec.id;
  });
}

describe.skipIf(!url)("summary lewat tombol", () => {
  beforeAll(async () => {
    await ensureAccount(url, sari);
    await ensureAccount(url, tono);
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${sari.id}, ${tono.id})`;
  });

  it("rantai gagal dimulai: hanya pemilik mengembalikan rekaman yang masih di antrean (bagian 36)", async () => {
    const read = async (id: string) =>
      (await withUser(url, sari.id, (tx) => tx.select({ status: recordings.status, requested: recordings.summaryRequestedAt }).from(recordings).where(eq(recordings.id, id))))[0];
    const id = await newRecording("transcribed");
    expect(await requestSummary(url, sari.id, id)).toBe(true);
    // Orang lain tidak mengubah apa pun.
    await undoQueued(url, tono.id, id, "transcribed");
    expect((await read(id)).status).toBe("queued");
    await undoQueued(url, sari.id, id, "transcribed");
    expect(await read(id)).toEqual({ status: "transcribed", requested: null });
    // Rekaman yang sudah tidak di antrean (rantai sudah maju) tidak disentuh.
    const done = await newRecording("done", new Date());
    await undoQueued(url, sari.id, done, "transcribed");
    expect((await read(done)).status).toBe("done");
  });

  it("pengaturan Buat summary otomatis bawaannya mati dan hanya diubah pemiliknya", async () => {
    expect(await readAutoSummary(url, sari.id)).toBe(false);
    expect(await saveAutoSummary(url, sari.id, true)).toBe(true);
    expect(await readAutoSummary(url, sari.id)).toBe(true);
    // Tono tidak bisa mengubah profil Sari: aturan baris profil hanya untuk dirinya sendiri.
    const changed = await withUser(url, tono.id, (tx) =>
      tx.update(profiles).set({ autoSummary: false }).where(eq(profiles.id, sari.id)).returning({ id: profiles.id }),
    );
    expect(changed).toHaveLength(0);
    expect(await readAutoSummary(url, sari.id)).toBe(true);
    await saveAutoSummary(url, sari.id, false);
  });

  it("rekaman baru tanpa mengisi kolom tidak meminta summary (bawaan now() dihapus di migrasi 0034)", async () => {
    const id = await withUser(url, sari.id, async (tx) => {
      const [rec] = await tx
        .insert(recordings)
        .values({ ownerId: sari.id, title: "Tanpa permintaan", source: "uploaded" })
        .returning({ id: recordings.id, requested: recordings.summaryRequestedAt });
      expect(rec.requested).toBeNull();
      return rec.id;
    });
    expect(id).toBeTruthy();
  });

  it("tombol memindahkan rekaman Transkrip siap ke antrean sekali saja, dengan jenis sesi yang dikoreksi", async () => {
    const id = await newRecording("transcribed");
    expect(await requestSummary(url, sari.id, id, { sessionType: "meeting" })).toBe(true);
    // Klik kedua (atau tab lain) tidak memulai rantai kedua.
    expect(await requestSummary(url, sari.id, id)).toBe(false);
    const [row] = await withUser(url, sari.id, (tx) =>
      tx
        .select({ status: recordings.status, requested: recordings.summaryRequestedAt, sessionType: recordings.sessionType })
        .from(recordings)
        .where(eq(recordings.id, id)),
    );
    expect(row.status).toBe("queued");
    expect(row.requested).not.toBeNull();
    expect(row.sessionType).toBe("meeting");
  });

  it("rekaman yang sudah selesai dan rekaman milik orang lain tidak bisa diminta summary-nya", async () => {
    const done = await newRecording("done", new Date());
    expect(await requestSummary(url, sari.id, done)).toBe(false);
    const waiting = await newRecording("transcribed");
    expect(await requestSummary(url, tono.id, waiting)).toBe(false);
    const [row] = await withUser(url, sari.id, (tx) => tx.select({ status: recordings.status }).from(recordings).where(eq(recordings.id, waiting)));
    expect(row.status).toBe("transcribed");
  });
});
