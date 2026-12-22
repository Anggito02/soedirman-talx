import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";
import { readRecordingTabs, saveRecordingTabs } from "@/lib/prefs/tabs-store";

/** Tab halaman rekaman (docs/PLAN.md bagian 40) terhadap Neon sungguhan: bawaan, simpan sebagian, dan hak ubah. */
const url = process.env.DATABASE_URL ?? "";
const run = `tabs-${Date.now()}`;
const gita = { id: `${run}-gita`, name: "Gita" };
const hadi = { id: `${run}-hadi`, name: "Hadi" };

describe.skipIf(!url)("tab halaman rekaman", () => {
  beforeAll(async () => {
    await Promise.all([ensureAccount(url, gita), ensureAccount(url, hadi)]);
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${gita.id}, ${hadi.id})`;
  });

  it("bawaannya tindak lanjut dan uji pemahaman mati", async () => {
    const tabs = await readRecordingTabs(url, gita.id);
    expect(tabs["tindak-lanjut"]).toBe(false);
    expect(tabs["uji-pemahaman"]).toBe(false);
    expect(tabs.transkrip).toBe(true);
  });

  it("menyimpan sebagian tanpa menghapus pilihan lain", async () => {
    await saveRecordingTabs(url, gita.id, { "tindak-lanjut": true });
    const tabs = await saveRecordingTabs(url, gita.id, { transkrip: false });
    expect(tabs["tindak-lanjut"]).toBe(true);
    expect(tabs.transkrip).toBe(false);
    expect(await readRecordingTabs(url, gita.id)).toEqual(tabs);
  });

  it("orang lain tidak bisa membaca atau mengubah pilihan Gita", async () => {
    const changed = await withUser(url, hadi.id, (tx) =>
      tx.update(profiles).set({ recordingTabs: {} }).where(eq(profiles.id, gita.id)).returning({ id: profiles.id }),
    );
    expect(changed).toHaveLength(0);
    const seen = await withUser(url, hadi.id, (tx) => tx.select({ tabs: profiles.recordingTabs }).from(profiles).where(eq(profiles.id, gita.id)));
    expect(seen).toHaveLength(0);
    expect((await readRecordingTabs(url, gita.id))["tindak-lanjut"]).toBe(true);
  });
});
