import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./db/migrations",
  // Hanya dipakai oleh `npm run db:migrate`; `db:generate` berjalan tanpa koneksi.
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
