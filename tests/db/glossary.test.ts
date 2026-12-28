import { neon } from "@neondatabase/serverless";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureAccount } from "@/lib/account/bootstrap";
import { withUser } from "@/lib/db/client";
import { brainRecordings, glossaryTerms, recordings } from "@/lib/db/schema";
import { glossaryEntries, glossaryHints, upsertLearnedTerms } from "@/lib/glossary/store";

/**
 * Kamus istilah per brain (docs/PLAN.md bagian 5 dan 10; Fase 2) terhadap Neon sungguhan.
 * Jalankan dengan `npm run test:db`.
 */
const url = process.env.DATABASE_URL ?? "";
const run = `gls-${Date.now()}`;
const sari = { id: `${run}-sari`, name: "Sari" };
const toni = { id: `${run}-toni`, name: "Toni" };

describe.skipIf(!url)("Kamus istilah", () => {
  let sariMain = "";
  let toniMain = "";
  let recordingId = "";

  beforeAll(async () => {
    sariMain = (await ensureAccount(url, sari)).mainBrain.id;
    toniMain = (await ensureAccount(url, toni)).mainBrain.id;
    recordingId = await withUser(url, sari.id, async (tx) => {
      const [rec] = await tx
        .insert(recordings)
        .values({ ownerId: sari.id, title: "Rapat", source: "uploaded" })
        .returning({ id: recordings.id });
      await tx.insert(brainRecordings).values({ brainId: sariMain, recordingId: rec.id, addedBy: sari.id });
      return rec.id;
    });
  });

  afterAll(async () => {
    const sql = neon(url);
    await sql`delete from profiles where id in (${sari.id}, ${toni.id})`;
  });

  it("pemilik menambah istilah dan istilah kembar (beda huruf besar) ditolak", async () => {
    await withUser(url, sari.id, (tx) =>
      tx.insert(glossaryTerms).values({ brainId: sariMain, term: "Soedirman-Talx", aliases: ["Sudirman Talk"] }),
    );
    const duplicate = await withUser(url, sari.id, (tx) =>
      tx.insert(glossaryTerms).values({ brainId: sariMain, term: "soedirman-talx" }).onConflictDoNothing().returning({ id: glossaryTerms.id }),
    );
    expect(duplicate).toEqual([]);
  });

  it("orang lain tidak melihat, mengubah, atau menulis ke kamus brain milik pemilik", async () => {
    const seen = await withUser(url, toni.id, (tx) => tx.select().from(glossaryTerms).where(eq(glossaryTerms.brainId, sariMain)));
    expect(seen).toEqual([]);
    const error = await withUser(url, toni.id, (tx) => tx.insert(glossaryTerms).values({ brainId: sariMain, term: "Palsu" })).then(
      () => null,
      (e: unknown) => e,
    );
    const message = [error, (error as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ");
    expect(message).toMatch(/row-level security/);
    // Memindahkan istilah milik sendiri ke brain orang lain juga ditolak.
    const own = await withUser(url, toni.id, async (tx) => {
      const [row] = await tx.insert(glossaryTerms).values({ brainId: toniMain, term: "Milik Toni" }).returning({ id: glossaryTerms.id });
      return row.id;
    });
    const moved = await withUser(url, toni.id, (tx) =>
      tx.update(glossaryTerms).set({ brainId: sariMain }).where(eq(glossaryTerms.id, own)),
    ).then(
      () => null,
      (e: unknown) => e,
    );
    expect([moved, (moved as Error | null)?.cause].map((e) => (e instanceof Error ? e.message : "")).join(" | ")).toMatch(/row-level security/);
  });

  it("istilah hasil koreksi ditambahkan, dan ejaan lain digabung tanpa duplikat", async () => {
    await withUser(url, sari.id, (tx) =>
      upsertLearnedTerms(tx, sariMain, [
        { term: "Hafizh", alias: "hafis" },
        { term: "Soedirman-Talx", alias: "Sudirman Tok" },
        { term: "Soedirman-Talx", alias: "Sudirman Talk" },
      ]),
    );
    const rows = await withUser(url, sari.id, (tx) => tx.select().from(glossaryTerms).where(eq(glossaryTerms.brainId, sariMain)));
    const byTerm = new Map(rows.map((r) => [r.term, r.aliases.slice().sort()]));
    expect(byTerm.get("Hafizh")).toEqual(["hafis"]);
    expect(byTerm.get("Soedirman-Talx")).toEqual(["Sudirman Talk", "Sudirman Tok"]);
  });

  it("batas 10 ejaan lain mempertahankan yang lama dan mengabaikan yang baru", async () => {
    const learned = Array.from({ length: 12 }, (_, i) => ({ term: "Banyak", alias: `salah${String(i + 1).padStart(2, "0")}` }));
    await withUser(url, sari.id, (tx) => upsertLearnedTerms(tx, sariMain, learned));
    const [row] = await withUser(url, sari.id, (tx) =>
      tx.select().from(glossaryTerms).where(and(eq(glossaryTerms.brainId, sariMain), eq(glossaryTerms.term, "Banyak"))),
    );
    expect(row.aliases).toHaveLength(10);
    expect(row.aliases.slice().sort()).toEqual(Array.from({ length: 10 }, (_, i) => `salah${String(i + 1).padStart(2, "0")}`));
  });

  it("alias dengan tanda kutip dan garis miring tersimpan apa adanya", async () => {
    await withUser(url, sari.id, (tx) => upsertLearnedTerms(tx, sariMain, [{ term: "Aneh", alias: 'ia "bilang" a\b' }]));
    const [row] = await withUser(url, sari.id, (tx) =>
      tx.select().from(glossaryTerms).where(and(eq(glossaryTerms.brainId, sariMain), eq(glossaryTerms.term, "Aneh"))),
    );
    expect(row.aliases).toEqual(['ia "bilang" a\b']);
  });

  it("petunjuk transkripsi memuat istilah brain yang memuat rekaman, bukan milik orang lain", async () => {
    const hints = await withUser(url, sari.id, (tx) => glossaryHints(tx, recordingId));
    expect(hints.sort()).toEqual(["Aneh", "Banyak", "Hafizh", "Soedirman-Talx"]);
  });

  it("kamus prompt membawa ejaan lain tiap istilah (docs/PLAN.md bagian 43)", async () => {
    const entries = await withUser(url, sari.id, (tx) => glossaryEntries(tx, recordingId));
    const byTerm = new Map(entries.map((e) => [e.term, e.aliases]));
    expect(byTerm.get("Soedirman-Talx")).toEqual(["Sudirman Talk", "Sudirman Tok"]);
    expect(entries.map((e) => e.term).sort()).toEqual(["Aneh", "Banyak", "Hafizh", "Soedirman-Talx"]);
  });
});
