import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readAsUser, withUser } from "@/lib/db/client";
import { dailyUsage, profiles, recordings, usageLog } from "@/lib/db/schema";
import { startTranscription } from "@/lib/pipeline/store";
import { DAILY_AI_REQUESTS, DAILY_AUDIO_MS, DAILY_RECORDINGS } from "@/lib/quota/limits";
import { returnAiQuota, takeAiQuota, takeRecordingQuota } from "@/lib/quota/store";

/** Batas harian per pengguna (docs/PLAN.md bagian 39). Jalankan dengan `npm run test:db`. */
const url = process.env.DATABASE_URL ?? "";
const run = `quota-${Date.now()}`;
const alice = `${run}-alice`;
const budi = `${run}-budi`;
const citra = `${run}-citra`;
const dewi = `${run}-dewi`;

const takeRecording = (id: string) => withUser(url, id, (tx) => takeRecordingQuota(tx, id));

describe.skipIf(!url)("batas harian", () => {
  beforeAll(async () => {
    for (const id of [alice, budi, citra, dewi]) await withUser(url, id, (tx) => tx.insert(profiles).values({ id, name: id }));
  });
  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${alice}, ${budi}, ${citra}, ${dewi})`;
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

  it("rekaman yang dibuat lebih dulu tidak bisa melewati lima jam audio saat mulai ditranskripsi", async () => {
    const HOUR = 60 * 60_000;
    const ids = (
      await withUser(url, dewi, (tx) =>
        tx
          .insert(recordings)
          .values(
            Array.from({ length: 4 }, () => ({
              ownerId: dewi,
              title: "uji",
              sessionType: "meeting" as const,
              source: "recorded" as const,
              status: "queued" as const,
              durationMs: 4 * HOUR,
            })),
          )
          .returning({ id: recordings.id }),
      )
    ).map((r) => r.id);
    const start = (id: string, checkQuota = true) => startTranscription(url, dewi, id, "uji", { checkQuota });
    const setStatus = (id: string, status: "queued" | "failed") =>
      withUser(url, dewi, (tx) => tx.update(recordings).set({ status }).where(eq(recordings.id, id)));

    // Yang kedua masih boleh (4 jam sebelumnya di bawah batas); sisanya tidak, walau semuanya mulai bersamaan.
    const started = await Promise.all(ids.map((id) => start(id)));
    expect(started.filter(Boolean)).toHaveLength(2);
    const [first, second] = ids.filter((_, i) => started[i]);
    const refused = ids[started.indexOf(false)];
    const rows = await withUser(url, dewi, (tx) => tx.select({ status: recordings.status }).from(recordings).where(eq(recordings.id, refused)));
    expect(rows).toEqual([{ status: "queued" }]);

    // Rekaman yang sudah berjalan tetap diselesaikan.
    expect(await start(refused, false)).toBe(true);
    await setStatus(refused, "failed");

    // Langkah yang diulang tidak menghitung dirinya sendiri, dan audio yang sudah tercatat tidak dihitung dua kali.
    expect(await start(first)).toBe(true);
    const log = (audioMs: number) =>
      withUser(url, dewi, (tx) =>
        tx.insert(usageLog).values({ ownerId: dewi, recordingId: second, stage: "transkripsi", model: "uji", audioMs }),
      );
    await log(4 * HOUR);
    expect(await start(first)).toBe(true);
    await log(HOUR);
    expect(await start(first)).toBe(false);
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
