import { defineConfig } from "@playwright/test";

/**
 * Tes alur utama lewat browser. Memakai Chrome yang sudah terpasang (tanpa mengunduh browser) dan
 * menjalankan server pengembangan bila belum ada yang berjalan di port 5173.
 */
export default defineConfig({
  testDir: "e2e",
  // Muatan pertama server pengembangan mengompilasi ulang halaman dan bisa lebih dari 30 detik.
  timeout: 60_000,
  // Tes memeriksa teks bahasa Indonesia; tanpa ini bahasa antarmuka mengikuti Accept-Language Chrome (Inggris).
  use: { baseURL: "http://localhost:5173", channel: "chrome", locale: "id-ID" },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173/masuk",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
