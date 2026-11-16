import { defineConfig } from "@playwright/test";

/**
 * Tes alur utama lewat browser. Memakai Chrome yang sudah terpasang (tanpa mengunduh browser) dan
 * menjalankan server pengembangan bila belum ada yang berjalan di port 5173.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: { baseURL: "http://localhost:5173", channel: "chrome" },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173/masuk",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
