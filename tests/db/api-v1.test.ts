import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount, type Account } from "@/lib/account/bootstrap";
import { decodeCursor, isClientRecording, listClientRecordings, readClientStatus, readIntisari } from "@/lib/api-v1/recordings";
import { withUser } from "@/lib/db/client";
import { brainRecordings, brains, recordings, summaries, transcriptSegments } from "@/lib/db/schema";
import { getRecordingHeader } from "@/lib/recordings/queries";
import { AppQuotaExceeded, insertRecording } from "@/lib/recordings/store";

/** API v1 (docs/PLAN.md bagian 41.3) terhadap Neon sungguhan: rekaman per aplikasi, idempoten, jatah, dan intisari. */
const url = process.env.DATABASE_URL ?? "";
const run = `apiv1-${Date.now()}`;
const rani = { id: `${run}-rani`, name: "Rani" };
const sigit = { id: `${run}-sigit`, name: "Sigit" };

let appA = "";
let appB = "";
let account: Account;

const layers = (inti: string) => ({
  inti,
  poinKunci: [{ teks: "Pembicara 1 mengusulkan jadwal", sumber: [1] }],
  tindakLanjut: [],
  topik: [{ judul: "Jadwal", isi: "Rapat berikutnya Senin. Semua setuju.", sumber: [1] }],
  peta: { konsep: [], hubungan: [] },
});

const create = (clientId: string, requestId: string | null, user = rani, acc = account) =>
  insertRecording(url, user.id, {
    title: `Rekaman ${run}`,
    sessionType: "meeting",
    source: "recorded",
    languageHint: null,
    originalFilename: null,
    recordedAt: null,
    layout: "standalone",
    mainBrainId: acc.mainBrain.id,
    inMainBrain: true,
    brainIds: [],
    client: { id: clientId, requestId },
  });

describe.skipIf(!url)("API v1", { timeout: 120_000 }, () => {
  beforeAll(async () => {
    [account] = await Promise.all([ensureAccount(url, rani), ensureAccount(url, sigit)]);
    const sql = neon(url);
    const rows = await sql`insert into api_clients (name, redirect_uris, scopes, daily_recording_limit) values
      (${`A ${run}`}, ${["https://a.test/cb"]}, ${["recordings:read", "recordings:write"]}, 50),
      (${`B ${run}`}, ${["https://b.test/cb"]}, ${["recordings:read", "recordings:write"]}, 1)
      returning id, name`;
    appA = rows.find((r) => String(r.name).startsWith("A "))?.id as string;
    appB = rows.find((r) => String(r.name).startsWith("B "))?.id as string;
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id like ${`${run}-%`}`;
    await sql`delete from api_clients where id in (${appA}, ${appB})`;
  });

  it("kunci idempoten yang sama mengembalikan rekaman yang sama", async () => {
    const first = await create(appA, "kunci-1");
    const again = await create(appA, "kunci-1");
    const other = await create(appA, "kunci-2");
    expect(again).toBe(first);
    expect(other).not.toBe(first);
    const [row] = await neon(url)`select client_id from recordings where id = ${first}`;
    expect(row.client_id).toBe(appA);
  });

  it("kunci yang sama dari dua pengguna dan percobaan serentak tidak bentrok", async () => {
    const sigitAccount = await ensureAccount(url, sigit);
    const [mine, theirs] = await Promise.all([create(appA, "kunci-bersama"), create(appA, "kunci-bersama", sigit, sigitAccount)]);
    expect(mine).not.toBe(theirs);
    const parallel = await Promise.all([create(appA, "kunci-serentak"), create(appA, "kunci-serentak"), create(appA, "kunci-serentak")]);
    expect(new Set(parallel).size).toBe(1);
  });

  it("jatah aplikasi atomik dan tidak kembali saat rekaman dihapus", async () => {
    const sql = neon(url);
    const [c] = await sql`insert into api_clients (name, redirect_uris, scopes, daily_recording_limit)
      values (${`C ${run}`}, ${["https://c.test/cb"]}, ${["recordings:write"]}, 2) returning id`;
    const appC = c.id as string;
    try {
      const results = await Promise.allSettled([create(appC, null), create(appC, null), create(appC, null), create(appC, null)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
      expect(results.filter((r) => r.status === "rejected" && r.reason instanceof AppQuotaExceeded)).toHaveLength(2);
      await sql`delete from recordings where client_id = ${appC}`;
      await expect(create(appC, null)).rejects.toBeInstanceOf(AppQuotaExceeded);
    } finally {
      await sql`delete from recordings where client_id = ${appC}`;
      await sql`delete from api_clients where id = ${appC}`;
    }
  });

  it("jatah harian aplikasi berlaku untuk semua penggunanya", async () => {
    await create(appB, null);
    await expect(create(appB, null)).rejects.toBeInstanceOf(AppQuotaExceeded);
    const sigitAccount = await ensureAccount(url, sigit);
    await expect(create(appB, null, sigit, sigitAccount)).rejects.toBeInstanceOf(AppQuotaExceeded);
  });

  it("aplikasi hanya melihat rekaman buatannya sendiri milik pemilik token", async () => {
    const mine = await create(appA, null);
    if (!mine) throw new Error("rekaman tidak dibuat");
    expect(await isClientRecording(url, rani.id, appA, mine)).toBe(true);
    expect(await isClientRecording(url, rani.id, appB, mine)).toBe(false);
    expect(await isClientRecording(url, sigit.id, appA, mine)).toBe(false);
    const { items } = await listClientRecordings(url, rani.id, appA, null, 50);
    expect(items.map((i) => i.id)).toContain(mine);
    expect((await listClientRecordings(url, sigit.id, appA, null, 50)).items.map((i) => i.id)).not.toContain(mine);
    expect((await readClientStatus(url, rani.id, mine))?.status).toBe("uploading");
    expect((await getRecordingHeader(url, rani.id, mine))?.clientName).toBe(`A ${run}`);
  });

  it("daftar berhalaman dengan kursor", async () => {
    const page1 = await listClientRecordings(url, rani.id, appA, null, 2);
    expect(page1.items).toHaveLength(2);
    const cursor = page1.nextCursor ? decodeCursor(page1.nextCursor) : null;
    expect(cursor).not.toBeNull();
    const page2 = await listClientRecordings(url, rani.id, appA, cursor, 2);
    expect(page2.items.map((i) => i.id)).not.toContain(page1.items[0].id);
    expect(decodeCursor("bukan-kursor")).toBeNull();
    expect(decodeCursor(btoa(`2020|${"-".repeat(36)}`))).toBeNull();
  });

  it("intisari: belum ada summary, lalu summary dasar dan versi Team Brain dengan nama pembicara", async () => {
    const id = await create(appA, null);
    if (!id) throw new Error("rekaman tidak dibuat");
    expect(await readIntisari(url, rani.id, id, null)).toEqual({ ok: false, reason: "summary_unavailable" });

    const team = await withUser(url, rani.id, async (tx) => {
      const [c] = await tx
        .insert(brains)
        .values({ type: "collective", ownerId: rani.id, workspaceId: account.workspace.id, name: "Tim Uji" })
        .returning({ id: brains.id });
      await tx.insert(brainRecordings).values({ brainId: c.id, recordingId: id, addedBy: rani.id });
      await tx.update(recordings).set({ status: "done" }).where(eq(recordings.id, id));
      await tx.insert(transcriptSegments).values({ recordingId: id, seq: 1, chunkSeq: 0, startMs: 4200, endMs: 6000, text: "jadwal", speaker: 0 });
      await tx.insert(summaries).values([
        { recordingId: id, brainId: account.mainBrain.id, layers: layers("Versi dasar"), model: "uji" },
        { recordingId: id, brainId: c.id, layers: layers("Versi tim"), model: "uji" },
      ]);
      return c.id;
    });
    await neon(url)`insert into recording_speakers (recording_id, speaker, name) values (${id}, 0, 'Rani Putri')`;

    const base = await readIntisari(url, rani.id, id, null);
    if (!base.ok) throw new Error(base.reason);
    expect(base.intisari.inti).toBe("Versi dasar");
    expect(base.intisari.brain.type).toBe("main");
    expect(base.intisari.poinKunci).toEqual([{ teks: "Rani Putri mengusulkan jadwal", ms: 4200 }]);
    expect(base.intisari.mindMap.edited).toBe(false);
    expect(base.intisari.mindMap.branches.length).toBeGreaterThan(0);
    expect(base.intisari.teamBrains).toEqual([{ id: team, name: "Tim Uji", hasSummary: true }]);
    expect(base.intisari.recording.speakerCount).toBe(1);

    const version = await readIntisari(url, rani.id, id, team);
    if (!version.ok) throw new Error(version.reason);
    expect(version.intisari.inti).toBe("Versi tim");
    expect(version.intisari.brain).toEqual({ id: team, name: "Tim Uji", type: "collective" });
    expect(await readIntisari(url, rani.id, id, account.mainBrain.id)).toEqual({ ok: false, reason: "not_found" });
    expect(await readIntisari(url, sigit.id, id, null)).toEqual({ ok: false, reason: "not_found" });
  });
});
