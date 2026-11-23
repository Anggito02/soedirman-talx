import { expect, test } from "@playwright/test";

test.describe("perangkat berbahasa Inggris", () => {
  test.use({ locale: "en-US" });

  test("kunjungan pertama mengikuti bahasa perangkat", async ({ page }) => {
    await page.goto("/masuk");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { name: "Sign in to your account" })).toBeVisible();
  });

  test("tombol bahasa beralih ke Indonesia dan pilihannya diingat", async ({ page }) => {
    // Tunggu sampai halaman siap dipakai (tombol hanya bekerja setelah JavaScript aktif).
    await page.goto("/masuk", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Language: English/ }).click();
    await expect(page.getByRole("heading", { name: "Masuk ke akunmu" })).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "id");
  });
});
