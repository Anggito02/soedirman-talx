import { expect, test } from "@playwright/test";

/** Alur tanpa login: halaman masuk tampil dan halaman privat tidak bisa dibuka. Alur terautentikasi menyusul. */
test("halaman masuk tampil", async ({ page }) => {
  await page.goto("/masuk");
  await expect(page).toHaveTitle(/Soedirman-Talx/);
  await expect(page.getByLabel(/email/i).first()).toBeVisible();
});

for (const path of ["/beranda", "/rekam", "/unggah"]) {
  test(`${path} mengarahkan tamu ke halaman masuk`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/masuk/);
  });
}

test("halaman persetujuan OAuth membawa tamu masuk lalu kembali", async ({ page }) => {
  await page.goto("/oauth/authorize?response_type=code&client_id=00000000-0000-4000-8000-000000000000&redirect_uri=https%3A%2F%2Fa.test%2Fcb");
  await expect(page).toHaveURL(/\/masuk\?next=%2Foauth%2Fauthorize/);
});

// Pengalihan dari server harus tetap HTTP 307, bukan halaman 200 yang mengalihkan lewat browser. Halaman yang
// mengalihkan dari page.tsx tidak boleh punya loading.tsx sendiri (docs/PLAN.md bagian 42).
test("halaman OAuth dan undangan mengalihkan tamu dengan HTTP 307", async ({ request }) => {
  for (const path of [
    "/oauth/authorize?response_type=code&client_id=00000000-0000-4000-8000-000000000000&redirect_uri=https%3A%2F%2Fa.test%2Fcb",
    `/undangan/${"A".repeat(43)}`,
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(response.headers().location, path).toMatch(/\/masuk/);
  }
});

test("Kelola Link dan API link berbagi menolak tamu", async ({ page, request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  await page.goto(`/rekaman/${id}/link`);
  await expect(page).toHaveURL(/\/masuk/);
  for (const [method, path] of [
    ["GET", `/api/shares/${id}`],
    ["DELETE", `/api/shares/${id}`],
    ["GET", `/api/recordings/${id}/shares`],
    ["POST", `/api/recordings/${id}/shares`],
  ] as const) {
    const response = await request.fetch(path, { method, data: {} });
    expect(response.status(), `${method} ${path}`).toBe(401);
  }
});

test("API rekaman menolak tamu", async ({ request }) => {
  const res = await request.get("/api/brains");
  expect([401, 403]).toContain(res.status());
});

test("API kamus istilah dan koreksi transkrip menolak tamu", async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  const glossary = await request.get(`/api/brains/${id}/glossary`);
  expect([401, 403]).toContain(glossary.status());
  const correction = await request.patch(`/api/recordings/${id}/segments/0`, { data: { text: "x" } });
  expect([401, 403]).toContain(correction.status());
});

test("API umpan balik dan preferensi summary menolak tamu", async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  for (const path of [`/api/recordings/${id}/feedback`, `/api/brains/${id}/feedback`, `/api/brains/${id}/prefs`]) {
    const res = await request.put(path, { data: { rating: 1 } });
    expect([401, 403]).toContain(res.status());
  }
  // Pengaturan tab halaman rekaman (docs/PLAN.md bagian 40).
  const tabs = await request.post("/api/pengaturan/tab-rekaman", { data: { transkrip: false } });
  expect([401, 403]).toContain(tabs.status());
  // Ucapan pembicara untuk tab Pembicara.
  const lines = await request.get("/api/recordings/00000000-0000-4000-8000-000000000000/speakers/0");
  expect([401, 403]).toContain(lines.status());
  // Halaman admin (docs/PLAN.md bagian 41).
  const fake = "00000000-0000-4000-8000-000000000000";
  for (const [method, path] of [
    ["POST", "/api/admin/aplikasi"],
    ["PATCH", `/api/admin/aplikasi/${fake}`],
    ["POST", `/api/admin/aplikasi/${fake}/secret`],
    ["PATCH", "/api/admin/pengguna/seseorang"],
    ["POST", "/api/admin/admin"],
    ["DELETE", "/api/admin/admin/seseorang"],
  ] as const) {
    const res = await request.fetch(path, { method, data: method === "DELETE" ? undefined : {} });
    expect([401, 403]).toContain(res.status());
  }
  // OAuth (docs/PLAN.md bagian 41.2): persetujuan dan pencabutan butuh login; endpoint token butuh kredensial aplikasi.
  const consent = await request.post("/api/oauth/authorize", { data: {} });
  expect([401, 403]).toContain(consent.status());
  const disconnect = await request.delete(`/api/pengaturan/aplikasi/${fake}`);
  expect([401, 403]).toContain(disconnect.status());
  const token = await request.post("/api/oauth/token", { form: { grant_type: "authorization_code", code: "x" } });
  expect(token.status()).toBe(401);
  expect((await token.json()).error).toBe("invalid_client");
  const wrongSecret = await request.post("/api/oauth/token", {
    form: { grant_type: "refresh_token", refresh_token: "x", client_id: fake, client_secret: "salah" },
  });
  expect(wrongSecret.status()).toBe(401);
  // API v1 (docs/PLAN.md bagian 41.3): tanpa token Bearer selalu 401 problem+json; spesifikasinya publik.
  for (const [method, path] of [
    ["GET", "/api/v1/recordings"],
    ["POST", "/api/v1/recordings"],
    ["GET", `/api/v1/recordings/${fake}`],
    ["PUT", `/api/v1/recordings/${fake}/chunks/0`],
    ["POST", `/api/v1/recordings/${fake}/finish`],
    ["GET", `/api/v1/recordings/${fake}/intisari`],
  ] as const) {
    const res = await request.fetch(path, { method, headers: { authorization: "Bearer stx_at_palsu" } });
    expect(res.status()).toBe(401);
    expect(res.headers()["content-type"]).toContain("application/problem+json");
    expect((await res.json()).code).toBe("invalid_token");
  }
  const spec = await request.get("/api/v1/openapi.json");
  expect(spec.status()).toBe(200);
  expect((await spec.json()).openapi).toBe("3.1.0");
});

test("API Collective Brain menolak tamu, dan tautan undangan mengarahkan tamu ke halaman masuk", async ({ page, request }) => {
  const brain = "00000000-0000-4000-8000-000000000000";
  for (const [method, path] of [
    ["POST", `/api/brains/${brain}/invites`],
    ["PATCH", `/api/brains/${brain}/members/pengguna`],
    ["POST", "/api/invites/accept"],
  ] as const) {
    const response = await request.fetch(path, { method, data: {} });
    expect(response.status(), `${method} ${path}`).toBe(401);
  }
  const token = "A".repeat(43);
  await page.goto(`/undangan/${token}`);
  await expect(page).toHaveURL(new RegExp(`/masuk[?]next=%2Fundangan%2F${token}$`));
});

