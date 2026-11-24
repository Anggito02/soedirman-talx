import { expect, test } from "@playwright/test";

/**
 * Aplikasi bisa dipasang ke layar utama (docs/PLAN.md bagian 25). Chrome hanya membaca manifest dari <head>; metadata
 * di vinext di-stream ke <body>, jadi tes ini menjaga tag yang ditulis langsung di layout akar.
 */
test("manifest dan ikon Apple ada di <head>, dan manifest bisa diambil", async ({ page, request }) => {
  await page.goto("/masuk");
  await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  // Bisa dua: milik layout dan milik metadata vinext (dipindahkan skripnya dari <body>). Yang penting ada di <head>.
  await expect(page.locator('head link[rel="apple-touch-icon"]').first()).toHaveAttribute("href", /apple-icon\.png/);
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const body = (await manifest.json()) as { display: string; icons: Array<{ sizes: string }> };
  expect(body.display).toBe("standalone");
  expect(body.icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
});

test("Chrome menganggap aplikasi bisa dipasang", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Pemeriksaan syarat pasang hanya ada di Chrome.");
  await page.goto("/masuk", { waitUntil: "networkidle" });
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  // Konteks uji Playwright dianggap mode penyamaran; selain itu tidak boleh ada galat.
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== "in-incognito")).toEqual([]);
});
