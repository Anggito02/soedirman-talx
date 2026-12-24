import { neon, Pool, type NeonQueryFunctionInTransaction, type NeonQueryInTransaction } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

type Database = ReturnType<typeof drizzle<typeof schema>>;
export type UserTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

type ReadQuery = (sql: NeonQueryFunctionInTransaction<false, false>) => NeonQueryInTransaction;

/**
 * Pembacaan cepat atas nama pengguna: satu permintaan HTTP ke Neon, tanpa membuka WebSocket.
 *
 * Seperti `withUser`, transaksinya lebih dulu berpindah ke `app_user` dan menyetel `app.user_id` lewat `set_app_user`
 * (menolak akun nonaktif dengan SQLSTATE `UA403`),
 * jadi aturan Row Level Security tetap berlaku. Hanya untuk SELECT; tulis lewat `withUser`.
 * Mengembalikan baris hasil `query`; validasi bentuknya di pemanggil. Tipe `query` tidak membatasi
 * jenis pernyataan; yang menjamin hanya-baca adalah opsi `readOnly` transaksi (ada tesnya).
 */
export async function readAsUser(databaseUrl: string, userId: string, query: ReadQuery): Promise<unknown[]> {
  if (!userId) throw new Error("readAsUser dipanggil tanpa identitas pengguna");
  const client = neon(databaseUrl);
  const results = await client.transaction(
    (tx) => [tx`set local role app_user`, tx`select set_app_user(${userId})`, query(tx)],
    { readOnly: true },
  );
  // Hasil `query` selalu yang terakhir; hasil yang hilang adalah galat, bukan "tidak ada baris".
  const rows = results.at(-1);
  if (results.length !== 3 || !rows) throw new Error("readAsUser: hasil query tidak ditemukan");
  return rows;
}

/**
 * Tanpa identitas pengguna (penerima link berbagi, Cron Trigger): berpindah ke `app_user` tanpa `app.user_id`, jadi
 * Row Level Security menolak semua baris. Hanya untuk memanggil fungsi SECURITY DEFINER yang memang publik
 * (`open_share_link`, `purge_share_links`; docs/PLAN.md bagian 27) dan fungsi OAuth `oauth_*` yang memeriksa
 * aplikasi lewat secret-nya (bagian 41.2). Mengembalikan baris hasil `query`.
 */
export async function callAsAnonymous(databaseUrl: string, query: ReadQuery): Promise<unknown[]> {
  const client = neon(databaseUrl);
  const results = await client.transaction((tx) => [tx`set local role app_user`, query(tx)]);
  const rows = results.at(-1);
  if (results.length !== 2 || !rows) throw new Error("callAsAnonymous: hasil query tidak ditemukan");
  return rows;
}

/**
 * Jalan utama untuk menulis data pengguna (dan membaca di dalam transaksi tulis).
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
      // `set_config('role', …, true)` sama dengan `set local role`; digabung supaya hemat satu perjalanan ke database.
      // `set_app_user` menyetel `app.user_id` dan menolak akun yang dinonaktifkan admin (docs/PLAN.md bagian 41).
      await tx.execute(sql`select set_config('role', 'app_user', true), set_app_user(${userId})`);
      return fn(tx);
    });
  } finally {
    // Galat saat menutup koneksi tidak boleh menimpa hasil atau galat asli transaksi.
    await pool.end().catch(() => {});
  }
}

/** Galat dari `set_app_user`: akun ini dinonaktifkan admin (docs/PLAN.md bagian 41). */
export function isDisabledAccountError(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === "UA403") return true;
  }
  return false;
}
