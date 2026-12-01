/*
 * Service worker Soedirman-Talx: membaca summary dan transkrip tanpa internet (docs/PLAN.md bagian 25, bagian 4).
 *
 * - Hanya halaman rekaman (/rekaman/<id>) dan Beranda yang disimpan.
 * - Respons halaman yang dibuka langsung ditahan di memori sampai halaman itu sendiri melapor kunci akunnya. Halaman
 *   yang dibuka lewat navigasi di dalam aplikasi tidak lewat sini, jadi HTML-nya diambil sekali di latar belakang (paling
 *   sering sekali per FRESH_MS).
 * - Sebelum disimpan ke cache akun ("baca-<kunci>"), HTML harus memuat penanda akun yang sama (data-akun-baca, ditulis
 *   kerangka halaman login). Jadi halaman tidak pernah masuk cache akun yang salah. Hanya satu akun disimpan per
 *   perangkat.
 * - Keluar akun menghapus semua cache "baca-*" (lihat tombol Keluar).
 * - Berkas build (/_next/static/) disimpan di cache statis supaya salinan halaman tetap interaktif.
 * Berkas ini ditulis tanpa build; aturannya diuji di src/lib/pwa/sw.test.ts.
 */

const STATIC_CACHE = "statis-v1";
const ACCOUNT_PREFIX = "baca-";
const META_CACHE = "baca-meta";
const ACCOUNT_KEY_URL = "/__akun";
const MAX_PAGES = 30;
const MAX_STATIC = 200;
const PRUNE_EVERY = 20;
/** Respons yang ditahan menunggu laporan akun dari halamannya, paling lama sebentar saja. */
const PENDING_MS = 2 * 60 * 1000;
/** Salinan yang lebih muda dari ini tidak diambil ulang di latar belakang. */
const FRESH_MS = 5 * 60 * 1000;
/** Jeda sebelum pengambilan di latar belakang. */
const BACKGROUND_DELAY_MS = 3000;
const SAVED_AT = "x-disimpan";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kunci simpanan halaman yang boleh dibaca offline, atau null. Kunci tanpa query, supaya satu halaman satu salinan. */
function pageKey(url) {
  const { pathname } = new URL(url);
  if (pathname === "/beranda") return pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 2 && parts[0] === "rekaman" && UUID.test(parts[1])) return pathname;
  return null;
}

function isStaticAsset(url) {
  return new URL(url).pathname.startsWith("/_next/static/");
}

/** Kunci akun dari halaman: heksadesimal pendek hasil SHA-256 (lihat offlineAccountKey). */
function validAccount(value) {
  return typeof value === "string" && /^[0-9a-f]{16,64}$/.test(value);
}

/** Respons halaman yang layak disimpan: berhasil, HTML, dan tidak dialihkan (mis. ke /masuk saat sesi habis). */
function cacheableResponse(response, requestUrl) {
  if (!response || !response.ok || response.redirected || response.type !== "basic") return false;
  if (new URL(response.url || requestUrl).pathname !== new URL(requestUrl).pathname) return false;
  return (response.headers.get("content-type") || "").includes("text/html");
}

/** HTML milik akun ini: kerangka halaman login menulis penandanya. */
function belongsTo(html, account) {
  return html.includes(`data-akun-baca="${account}"`);
}

const OFFLINE_PAGE = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline — Soedirman-Talx</title>
<style>
  body { margin: 0; font-family: system-ui, sans-serif; background: #f6f7fb; color: #141b3d; }
  main { max-width: 32rem; margin: 0 auto; padding: 3rem 1.25rem; }
  h1 { font-size: 1.6rem; margin: 0 0 .75rem; }
  p { line-height: 1.6; color: #556080; }
  a { color: #1e2a5e; font-weight: 700; }
  @media (prefers-color-scheme: dark) { body { background: #111318; color: #e7e9ee; } p { color: #a4aab8; } a { color: #a9b6f2; } }
</style></head>
<body><main>
  <h1>Kamu sedang offline</h1>
  <p>Halaman ini belum pernah dibuka di perangkat ini, jadi belum bisa dibaca tanpa internet. Summary dan transkrip
  rekaman yang pernah kamu buka tetap bisa dibaca.</p>
  <p><a href="/beranda">Buka Beranda</a></p>
  <p lang="en">You are offline. This page has not been opened on this device yet.</p>
</main></body></html>`;

/* Hanya untuk tes: aturan di atas dipakai ulang tanpa menjalankan service worker. */
if (typeof self !== "undefined" && self.__ujiAturanBaca) {
  self.__ujiAturanBaca({ pageKey, isStaticAsset, validAccount, cacheableResponse, belongsTo, OFFLINE_PAGE });
}

if (typeof self !== "undefined" && typeof self.registration !== "undefined") {
  /** @type {Map<string, {response: Response, at: number}>} */
  const pending = new Map();
  /**
   * Naik setiap kali Keluar. Pengambilan yang dimulai sebelum Keluar tetapi selesai sesudahnya tidak menulis apa pun
   * (docs/PLAN.md bagian 36).
   */
  let generation = 0;
  /** Jumlah berkas statis yang disimpan sejak service worker ini menyala; cache dipangkas sekali per PRUNE_EVERY. */
  let staticPuts = 0;

  /** Respons yang ditahan terlalu lama (halamannya tidak pernah melapor) dibuang. */
  const dropStalePending = () => {
    for (const [k, v] of pending) if (Date.now() - v.at > PENDING_MS) pending.delete(k);
  };

  const readAccount = async () => {
    const meta = await caches.open(META_CACHE);
    const hit = await meta.match(ACCOUNT_KEY_URL);
    const value = hit ? await hit.text() : null;
    return validAccount(value) ? value : null;
  };

  const forgetAll = async () => {
    generation += 1;
    pending.clear();
    for (const name of await caches.keys()) {
      if (name.startsWith(ACCOUNT_PREFIX)) await caches.delete(name);
    }
  };

  /** Akun yang sedang memakai perangkat; simpanan akun lain dihapus. */
  const setAccount = async (account) => {
    const current = await readAccount();
    if (current === account) return;
    for (const name of await caches.keys()) {
      if (name.startsWith(ACCOUNT_PREFIX) && name !== META_CACHE && name !== ACCOUNT_PREFIX + account) await caches.delete(name);
    }
    const meta = await caches.open(META_CACHE);
    await meta.put(ACCOUNT_KEY_URL, new Response(account));
  };

  const prune = async (cache, max) => {
    const keys = await cache.keys();
    for (const request of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(request);
  };

  /**
   * Halaman melapor bahwa ia milik akun ini. Respons yang ditahan untuknya dipakai; bila tidak ada (navigasi di dalam
   * aplikasi), HTML-nya diambil sekali di latar belakang, kecuali salinannya masih baru.
   */
  const commitPage = async (account, url, saveData) => {
    const key = pageKey(url);
    if (!key) return;
    const started = generation;
    const held = pending.get(key);
    pending.delete(key);
    dropStalePending();
    await setAccount(account);
    if (started !== generation) return;
    const cache = await caches.open(ACCOUNT_PREFIX + account);
    let response = held && Date.now() - held.at <= PENDING_MS ? held.response : null;
    if (!response) {
      // Pengambilan di latar belakang merender halaman sekali lagi di server dan mengunduh HTML-nya: dilewati dalam
      // mode hemat data, dan ditunda sebentar supaya tidak bersaing dengan halaman yang sedang dibuka.
      if (saveData || self.navigator?.connection?.saveData) return;
      const existing = await cache.match(key);
      const savedAt = Number(existing?.headers.get(SAVED_AT) ?? 0);
      if (existing && Date.now() - savedAt < FRESH_MS) return;
      await new Promise((resolve) => setTimeout(resolve, BACKGROUND_DELAY_MS));
      const fetched = await fetch(key, { credentials: "same-origin", headers: { accept: "text/html" } }).catch(() => null);
      if (!fetched || !cacheableResponse(fetched, new URL(key, self.location.origin).href)) return;
      response = fetched;
    }
    const html = await response.text();
    if (!belongsTo(html, account) || started !== generation) return;
    const headers = new Headers(response.headers);
    headers.set(SAVED_AT, String(Date.now()));
    // Dihapus dulu supaya urutan kunci menjadi urutan terakhir dibuka (yang paling lama dibuang).
    await cache.delete(key);
    await cache.put(key, new Response(html, { status: 200, headers }));
    await prune(cache, MAX_PAGES);
  };

  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (event) => {
    event.waitUntil(
      (async () => {
        for (const name of await caches.keys()) {
          if (name.startsWith("statis-") && name !== STATIC_CACHE) await caches.delete(name);
        }
        await self.clients.claim();
      })(),
    );
  });

  self.addEventListener("message", (event) => {
    const data = event.data || {};
    if (data.type === "keluar") {
      event.waitUntil(
        (async () => {
          await forgetAll();
          await caches.delete(META_CACHE);
        })(),
      );
    } else if (data.type === "halaman" && validAccount(data.akun) && typeof data.url === "string") {
      event.waitUntil(commitPage(data.akun, data.url, data.hemat === true));
    }
  });

  const handleNavigation = async (event) => {
    const request = event.request;
    const key = pageKey(request.url);
    try {
      const response = await fetch(request);
      if (key && cacheableResponse(response, request.url)) {
        pending.set(key, { response: response.clone(), at: Date.now() });
        dropStalePending();
      }
      return response;
    } catch {
      const account = await readAccount();
      if (key && account) {
        const cache = await caches.open(ACCOUNT_PREFIX + account);
        const hit = await cache.match(key);
        if (hit) return hit;
      }
      return new Response(OFFLINE_PAGE, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
    }
  };

  const handleStatic = async (request) => {
    const cache = await caches.open(STATIC_CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      await cache.put(request, response.clone());
      // Dipangkas pada berkas pertama dan sekali tiap PRUNE_EVERY berkas, bukan pada setiap berkas.
      if (staticPuts++ % PRUNE_EVERY === 0) await prune(cache, MAX_STATIC);
    }
    return response;
  };

  self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
    if (request.mode === "navigate") {
      event.respondWith(handleNavigation(event));
    } else if (isStaticAsset(request.url)) {
      event.respondWith(handleStatic(request));
    }
  });
}
