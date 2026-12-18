import { describe, expect, it } from "vitest";
import { importAiSealKey, isSealedAiDoc, sealAiHash } from "./ai-seal";
import { sourceHashOf } from "./mindmap-doc";

const secret = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i + 1)));
const other = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
const target = { recordingId: "r1", brainId: "b1", kind: "mindmap" as const, summaryAt: "2026-12-18T01:02:03.456Z" };
const aiDoc = { center: "Rapat", form: "ibis", branches: [{ id: "1", text: "Isu", children: [] }] };

async function proofFor(doc: unknown, key: CryptoKey) {
  const sidik = await sourceHashOf(doc);
  return { sidik, segel: await sealAiHash(key, target, sidik) };
}

describe("segel versi AI peta", () => {
  it("dokumen yang sama dengan versi AI bersegel diterima", async () => {
    const key = await importAiSealKey(secret);
    expect(key).not.toBeNull();
    const proof = await proofFor(aiDoc, key!);
    // Dokumen dikirim lewat JSON, seperti dari browser.
    expect(await isSealedAiDoc(key, target, JSON.parse(JSON.stringify(aiDoc)), proof)).toBe(true);
  });

  it("dokumen yang berbeda, segel palsu, target lain, atau kunci lain ditolak", async () => {
    const key = (await importAiSealKey(secret))!;
    const proof = await proofFor(aiDoc, key);
    const edited = { ...aiDoc, center: "Rapat diubah" };
    expect(await isSealedAiDoc(key, target, edited, proof)).toBe(false);
    // Sidik dokumen suntingan tanpa segel yang sah dari server.
    expect(await isSealedAiDoc(key, target, edited, { sidik: await sourceHashOf(edited), segel: proof.segel })).toBe(false);
    expect(await isSealedAiDoc(key, target, aiDoc, { sidik: proof.sidik, segel: "bukan-segel" })).toBe(false);
    expect(await isSealedAiDoc(key, { ...target, brainId: "b2" }, aiDoc, proof)).toBe(false);
    expect(await isSealedAiDoc(key, { ...target, kind: "concept" }, aiDoc, proof)).toBe(false);
    // Summary sudah disusun ulang: segel versi AI lama tidak berlaku lagi.
    expect(await isSealedAiDoc(key, { ...target, summaryAt: "2026-12-18T09:00:00.000Z" }, aiDoc, proof)).toBe(false);
    expect(await isSealedAiDoc(await importAiSealKey(other), target, aiDoc, proof)).toBe(false);
  });

  it("tanpa kunci atau tanpa bukti, dokumen selalu dianggap suntingan", async () => {
    const key = (await importAiSealKey(secret))!;
    expect(await isSealedAiDoc(null, target, aiDoc, await proofFor(aiDoc, key))).toBe(false);
    expect(await isSealedAiDoc(key, target, aiDoc, undefined)).toBe(false);
    expect(await importAiSealKey(undefined)).toBeNull();
    expect(await importAiSealKey("pendek")).toBeNull();
  });
});
