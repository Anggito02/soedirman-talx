import { neon } from "@neondatabase/serverless";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readAsUser, withUser } from "@/lib/db/client";
import { dailyUsage, profiles, recordings, usageLog } from "@/lib/db/schema";
import { startTranscription, WAITING_TURN } from "@/lib/pipeline/store";
import { MAX_DURATION_MS } from "@/lib/recordings/limits";
import { STALE_MINUTES } from "@/lib/recordings/status";
import { DAILY_AI_REQUESTS, DAILY_AUDIO_MS, DAILY_RECORDINGS } from "@/lib/quota/limits";
import { returnAiQuota, takeAiQuota, takeRecordingQuota } from "@/lib/quota/store";

/** Batas harian per pengguna (docs/PLAN.md bagian 39). Jalankan dengan `npm run test:db`. */
const url = process.env.DATABASE_URL ?? "";
const run = `quota-${Date.now()}`;
const alice = `${run}-alice`;
const budi = `${run}-budi`;
const citra = `${run}-citra`;
const dewi = `${run}-dewi`;
const eko = `${run}-eko`;
const fitri = `${run}-fitri`;

const takeRecording = (id: string) => withUser(url, id, (tx) => takeRecordingQuota(tx, id));

// Tiap tes memakai penggunanya sendiri, jadi boleh berjalan bersamaan.
describe.skipIf(!url).concurrent("batas harian", () => {
  beforeAll(async () => {
    for (const id of [alice, budi, citra, dewi, eko, fitri]) await withUser(url, id, (tx) => tx.insert(profiles).values({ id, name: id }));
  });
  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${alice}, ${budi}, ${citra}, ${dewi}, ${eko}, ${fitri})`;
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

  describe("giliran transkripsi", () => {
    // Durasi palsu: browser mengaku satu detik. Batasnya harus memakai audio yang tercatat.
    const seed = (owner: string, statuses: ("queued" | "transcribing")[], updatedAt = new Date()) =>
      withUser(url, owner, async (tx) => {
        const rows = await tx
          .insert(recordings)
          .values(
            statuses.map((status) => ({
              ownerId: owner,
              title: "uji",
              sessionType: "meeting" as const,
              source: "recorded" as const,
              durationMs: 1000,
              status,
              updatedAt,
            })),
          )
          .returning({ id: recordings.id });
        return rows.map((r) => r.id);
      });
    const start = (owner: string, id: string, resumed = false) => startTranscription(url, owner, id, "uji", { resumed });
    const log = (owner: string, audioMs: number) =>
      withUser(url, owner, (tx) => tx.insert(usageLog).values({ ownerId: owner, stage: "transkripsi", model: "uji", audioMs }));

    it("rekaman yang mulai bersamaan: tepat satu yang jalan, sisanya menunggu", async () => {
      const ids = await seed(dewi, ["queued", "queued", "queued"]);
      const turns = await Promise.all(ids.map((id) => start(dewi, id)));
      expect([...turns].sort()).toEqual(["start", "wait", "wait"]);
      const rows = await withUser(url, dewi, (tx) =>
        tx.select({ id: recordings.id, status: recordings.status, progress: recordings.progress }).from(recordings),
      );
      expect(rows.find((r) => r.id === ids[turns.indexOf("wait")])).toMatchObject({ status: "queued", progress: WAITING_TURN });
      // Langkah yang diulang dan instance lanjutan tidak kehilangan gilirannya.
      expect(await start(dewi, ids[turns.indexOf("start")])).toBe("start");
    });

    it("sesudah lima jam audio: rekaman baru ditolak, yang sudah mulai diselesaikan sampai batas atasnya", async () => {
      const [fresh, partial] = await seed(eko, ["queued", "queued"]);
      await log(eko, DAILY_AUDIO_MS);
      expect(await start(eko, fresh)).toBe("quota");
      expect(await start(eko, partial, true)).toBe("start");
      expect(await start(eko, partial)).toBe("start");
      await log(eko, MAX_DURATION_MS);
      expect(await start(eko, partial)).toBe("quota");
    });

    it("rekaman lain yang macet tidak menahan giliran, dan rekaman yang sudah dihapus tidak ditranskripsi", async () => {
      await seed(fitri, ["transcribing"], new Date(Date.now() - (STALE_MINUTES + 1) * 60_000));
      const [next] = await seed(fitri, ["queued"]);
      expect(await start(fitri, next)).toBe("start");
      expect(await start(fitri, crypto.randomUUID())).toBe("gone");
    });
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
