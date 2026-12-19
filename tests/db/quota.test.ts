import { neon } from "@neondatabase/serverless";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readAsUser, withUser } from "@/lib/db/client";
import { dailyUsage, profiles, usageLog } from "@/lib/db/schema";
import { DAILY_AI_REQUESTS, DAILY_AUDIO_MS, DAILY_RECORDINGS } from "@/lib/quota/limits";
import { returnAiQuota, takeAiQuota, takeRecordingQuota } from "@/lib/quota/store";

/** Batas harian per pengguna (docs/PLAN.md bagian 39). Jalankan dengan `npm run test:db`. */
const url = process.env.DATABASE_URL ?? "";
const run = `quota-${Date.now()}`;
const alice = `${run}-alice`;
const budi = `${run}-budi`;
const citra = `${run}-citra`;

const takeRecording = (id: string) => withUser(url, id, (tx) => takeRecordingQuota(tx, id));

describe.skipIf(!url)("batas harian", () => {
  beforeAll(async () => {
    for (const id of [alice, budi, citra]) await withUser(url, id, (tx) => tx.insert(profiles).values({ id, name: id }));
  });
  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${alice}, ${budi}, ${citra})`;
  });

  it("permintaan AI serentak tidak bisa melewati batas, dan jatah bisa dikembalikan", async () => {
    await withUser(url, alice, (tx) => tx.execute(`insert into daily_usage (owner_id, day, ai_requests)
      values ('${alice}', (now() at time zone 'Asia/Jakarta')::date, ${DAILY_AI_REQUESTS - 2})`));
    const results = await Promise.all(Array.from({ length: 5 }, () => takeAiQuota(url, alice)));
    expect(results.filter(Boolean)).toHaveLength(2);
    expect(await takeAiQuota(url, alice)).toBe(false);
    await returnAiQuota(url, alice);
    expect(await takeAiQuota(url, alice)).toBe(true);
  });

  it("rekaman ke-11 ditolak, dan jatah kembali bila pembuatan rekaman gagal", async () => {
    await withUser(url, budi, (tx) => tx.execute(`insert into daily_usage (owner_id, day, recordings)
      values ('${budi}', (now() at time zone 'Asia/Jakarta')::date, ${DAILY_RECORDINGS - 1})`));
    await expect(
      withUser(url, budi, async (tx) => {
        await takeRecordingQuota(tx, budi);
        throw new Error("gagal membuat rekaman");
      }),
    ).rejects.toThrow("gagal membuat rekaman");
    expect(await takeRecording(budi)).toBe(true);
    expect(await takeRecording(budi)).toBe(false);
  });

  it("lima jam audio hari ini menutup rekaman baru; audio kemarin tidak dihitung", async () => {
    const log = (audioMs: number, createdAt: Date) =>
      withUser(url, citra, (tx) =>
        tx.insert(usageLog).values({ ownerId: citra, stage: "transkripsi", model: "uji", audioMs, createdAt }),
      );
    await log(DAILY_AUDIO_MS, new Date(Date.now() - 25 * 60 * 60_000));
    expect(await takeRecording(citra)).toBe(true);
    await log(DAILY_AUDIO_MS, new Date());
    expect(await takeRecording(citra)).toBe(false);
  });

  it("pengguna lain tidak bisa membaca, menulis, atau menghapus hitungannya", async () => {
    expect(await readAsUser(url, budi, (sql) => sql`select 1 from daily_usage where owner_id = ${alice}`)).toEqual([]);
    const changed = await withUser(url, budi, (tx) => tx.update(dailyUsage).set({ aiRequests: 0 }).returning({ owner: dailyUsage.ownerId }));
    expect(changed.every((r) => r.owner === budi)).toBe(true);
    await expect(
      withUser(url, budi, (tx) => tx.insert(dailyUsage).values({ ownerId: alice, day: "2020-01-01" })),
    ).rejects.toThrow();
    await expect(withUser(url, budi, (tx) => tx.delete(dailyUsage))).rejects.toThrow();
  });
});
