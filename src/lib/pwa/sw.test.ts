import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { offlineAccountKey } from "./offline";

/**
 * Aturan service worker `public/sw.js` (docs/PLAN.md bagian 25, bagian 4): halaman mana yang boleh disimpan untuk
 * dibaca offline, dan kapan sebuah halaman dianggap milik akun tertentu. Berkasnya dijalankan di konteks terpisah
 * tanpa `self.registration`, jadi hanya aturannya yang terbaca.
 */
interface Rules {
  pageKey(url: string): string | null;
  isStaticAsset(url: string): boolean;
  validAccount(value: unknown): boolean;
  cacheableResponse(response: unknown, requestUrl: string): boolean;
  belongsTo(html: string, account: string): boolean;
  OFFLINE_PAGE: string;
}

function loadRules(): Rules {
  let rules: Rules | null = null;
  const code = readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8");
  runInNewContext(code, { URL, self: { __ujiAturanBaca: (r: Rules) => (rules = r) } });
  if (!rules) throw new Error("aturan service worker tidak terbaca");
  return rules;
}

const rules = loadRules();
const base = "https://contoh.workers.dev";
const id = "3f2a8c1e-1b2c-4d5e-8f90-123456789abc";

const response = (init: { ok?: boolean; redirected?: boolean; type?: string; url?: string; contentType?: string }) => ({
  ok: init.ok ?? true,
  redirected: init.redirected ?? false,
  type: init.type ?? "basic",
  url: init.url ?? `${base}/rekaman/${id}`,
  headers: new Headers({ "content-type": init.contentType ?? "text/html; charset=utf-8" }),
});

describe("service worker membaca offline", () => {
  it("hanya halaman rekaman dan Beranda yang disimpan, tanpa query", () => {
    expect(rules.pageKey(`${base}/rekaman/${id}`)).toBe(`/rekaman/${id}`);
    expect(rules.pageKey(`${base}/rekaman/${id}?segmen=4`)).toBe(`/rekaman/${id}`);
    expect(rules.pageKey(`${base}/beranda?halaman=2`)).toBe("/beranda");
    for (const path of [`/rekaman/${id}/link`, "/rekaman/bukan-uuid", "/bagikan/abc", "/masuk", "/pengaturan", `/api/recordings/${id}`, "/brain/x"]) {
      expect(rules.pageKey(`${base}${path}`), path).toBeNull();
    }
  });

  it("berkas build disimpan di cache statis", () => {
    expect(rules.isStaticAsset(`${base}/_next/static/chunks/a-123.js`)).toBe(true);
    expect(rules.isStaticAsset(`${base}/api/recordings`)).toBe(false);
  });

  it("respons yang dialihkan, gagal, atau bukan HTML tidak disimpan", () => {
    const url = `${base}/rekaman/${id}`;
    expect(rules.cacheableResponse(response({}), url)).toBe(true);
    expect(rules.cacheableResponse(response({ ok: false }), url)).toBe(false);
    expect(rules.cacheableResponse(response({ redirected: true, url: `${base}/masuk` }), url)).toBe(false);
    expect(rules.cacheableResponse(response({ type: "opaqueredirect" }), url)).toBe(false);
    expect(rules.cacheableResponse(response({ contentType: "application/json" }), url)).toBe(false);
    expect(rules.cacheableResponse(response({ url: `${base}/masuk` }), url)).toBe(false);
  });

  it("halaman hanya disimpan untuk akun yang penandanya ada di HTML", async () => {
    const mine = await offlineAccountKey("pengguna-a");
    const other = await offlineAccountKey("pengguna-b");
    expect(mine).not.toBe(other);
    expect(rules.validAccount(mine)).toBe(true);
    expect(rules.validAccount("../../etc")).toBe(false);
    const html = `<div class="min-h-screen" data-akun-baca="${mine}">isi</div>`;
    expect(rules.belongsTo(html, mine)).toBe(true);
    expect(rules.belongsTo(html, other)).toBe(false);
  });

  it("halaman offline menjelaskan bahwa halaman itu belum pernah dibuka", () => {
    expect(rules.OFFLINE_PAGE).toContain("Kamu sedang offline");
  });
});
