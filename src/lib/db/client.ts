import { Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

type Database = ReturnType<typeof drizzle<typeof schema>>;
export type UserTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Satu-satunya jalan untuk membaca atau menulis data pengguna.
 *
 * Membuka transaksi, berpindah ke peran `app_user`, menyetel `app.user_id` (dibaca oleh
 * aturan Row Level Security di ./schema.ts), lalu menjalankan `fn`. Koneksi dibuat dan ditutup per panggilan
 * karena Workers tidak boleh memakai ulang soket antar-permintaan.
 */
export async function withUser<T>(
  databaseUrl: string,
  userId: string,
  fn: (tx: UserTransaction) => Promise<T>,
): Promise<T> {
  if (!userId) throw new Error("withUser dipanggil tanpa identitas pengguna");
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const db = drizzle(pool, { schema });
    return await db.transaction(async (tx) => {
      // Peran koneksi adalah pemilik database dan melewati RLS; `app_user` tidak.
      await tx.execute(sql`set local role app_user`);
      await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
      return fn(tx);
    });
  } finally {
    // Galat saat menutup koneksi tidak boleh menimpa hasil atau galat asli transaksi.
    await pool.end().catch(() => {});
  }
}
