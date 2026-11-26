import { expect, test } from "@playwright/test";

/**
 * Membaca tanpa internet (docs/PLAN.md bagian 25, bagian 4). Tanpa login: service worker didaftarkan dari halaman
 * masuk, lalu navigasi saat offline ke halaman yang belum pernah disimpan harus mendapat halaman offline, bukan galat
 * browser. Salinan halaman rekaman butuh login, jadi diuji pemilik di HP dalam mode pesawat.
 */
test("halaman yang belum pernah dibuka mendapat halaman offline dari service worker", async ({ page, context }) => {
  await page.goto("/masuk");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  // Halaman baru dikendalikan service worker setelah dimuat ulang.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  try {
    await page.goto("/beranda");
    await expect(page.getByRole("heading", { name: "Kamu sedang offline" })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});
