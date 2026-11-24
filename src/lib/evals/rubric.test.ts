import { describe, expect, it } from "vitest";
import { RestAiRunner } from "@/lib/ai/workers-ai-rest";
import type { SummaryLayers } from "@/lib/pipeline/schemas";
import { average, scoreRubric } from "./rubric";

const layers = (inti: string): SummaryLayers => ({ inti, poinKunci: [], topik: [], peta: { konsep: [], hubungan: [] }, tindakLanjut: [] });

describe("skor rubrik", () => {
  it("summary tanpa masalah dan mudah dipahami mendapat 100", () => {
    expect(scoreRubric(layers("Satu. Dua."), { skorMudahDipahami: 5, masalah: [] }, []).skor).toBe(100);
  });

  it("tiap kriteria yang gagal menurunkan skor seperempat; mudah dipahami proporsional", () => {
    const score = scoreRubric(
      layers("A. B. C. D. E. F."),
      { skorMudahDipahami: 3, masalah: [{ jenis: "tidak_didukung", butir: "x", alasan: "y" }] },
      [{ jenis: "topik_hilang" }],
    );
    expect(score).toMatchObject({ sesuaiSumber: false, lengkap: false, ringkas: false, mudahDipahami: 3 });
    expect(score.skor).toBe(15);
    expect(score.masalah).toEqual({ tidakDidukung: 1, topikHilang: 1, sulitDipahami: 0 });
  });

  it("rata-rata satu desimal; kosong jadi null", () => {
    expect(average([100, 85, 70])).toBe(85);
    expect(average([90, 85])).toBe(87.5);
    expect(average([])).toBeNull();
  });
});

describe("Workers AI lewat REST", () => {
  it("mengirim token dan mengembalikan `result`; galat menyebut pesan Cloudflare, bukan token", async () => {
    const seen: Array<{ url: string; auth: string | null }> = [];
    const ok = new RestAiRunner("akun", "rahasia", async (url, init) => {
      seen.push({ url: String(url), auth: new Headers(init?.headers).get("authorization") });
      return Response.json({ success: true, result: { response: "halo" } });
    });
    expect(await ok.run("@cf/model", { prompt: "x" })).toEqual({ response: "halo" });
    expect(seen[0]).toEqual({ url: "https://api.cloudflare.com/client/v4/accounts/akun/ai/run/@cf/model", auth: "Bearer rahasia" });

    const denied = new RestAiRunner("akun", "rahasia", async () =>
      Response.json({ success: false, errors: [{ message: "Authentication error" }] }, { status: 403 }),
    );
    const error = await denied.run("@cf/model", {}).catch((e: Error) => e.message);
    expect(error).toBe("Workers AI REST 403: Authentication error");

    // Nama model dengan "?" atau ".." tidak boleh mengarahkan panggilan ke jalur API lain.
    let called = false;
    const guarded = new RestAiRunner("akun", "rahasia", async () => {
      called = true;
      return Response.json({ success: true, result: {} });
    });
    await expect(guarded.run("@cf/model?x=1", {})).rejects.toThrow("Nama model tidak sah");
    await expect(guarded.run("@cf/../../tokens", {})).rejects.toThrow("Nama model tidak sah");
    expect(called).toBe(false);
  });
});
