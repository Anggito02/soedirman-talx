import { sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type UserTransaction } from "@/lib/db/client";
import { DAILY_AI_REQUESTS, DAILY_AUDIO_MS, DAILY_RECORDINGS } from "./limits";

/**
 * Batas harian per pengguna (docs/PLAN.md bagian 39). Hitungan bertambah lewat satu pernyataan atomik yang hanya
 * berhasil selama batasnya belum tercapai, jadi permintaan serentak tidak bisa melewatinya.
 */

const TODAY = sql`(now() at time zone 'Asia/Jakarta')::date`;
const DAY_START = sql`(date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta')`;

/**
 * Mengambil satu jatah rekaman. Ditolak bila jumlah rekaman, atau lama audio yang ditranskripsi hari ini, sudah mencapai
 * batas. Dipanggil di transaksi yang membuat rekaman, jadi jatahnya kembali bila pembuatannya gagal.
 */
export async function takeRecordingQuota(tx: UserTransaction, userId: string): Promise<boolean> {
  const audio = await tx.execute(sql`
    select coalesce(sum(audio_ms), 0)::float8 as ms from usage_log
    where owner_id = ${userId} and stage = 'transkripsi' and created_at >= ${DAY_START}`);
  if (z.object({ ms: z.number() }).parse(audio.rows[0]).ms >= DAILY_AUDIO_MS) return false;
  const taken = await tx.execute(sql`
    insert into daily_usage as d (owner_id, day, recordings) values (${userId}, ${TODAY}, 1)
    on conflict (owner_id, day) do update set recordings = d.recordings + 1
    where d.recordings < ${DAILY_RECORDINGS}
    returning d.recordings`);
  return taken.rows.length === 1;
}

/** Mengambil satu jatah permintaan AI tambahan; `false` bila jatah hari ini habis. */
export async function takeAiQuota(databaseUrl: string, userId: string): Promise<boolean> {
  return withUser(databaseUrl, userId, async (tx) => {
    const taken = await tx.execute(sql`
      insert into daily_usage as d (owner_id, day, ai_requests) values (${userId}, ${TODAY}, 1)
      on conflict (owner_id, day) do update set ai_requests = d.ai_requests + 1
      where d.ai_requests < ${DAILY_AI_REQUESTS}
      returning d.ai_requests`);
    return taken.rows.length === 1;
  });
}

/** Mengembalikan jatah yang tidak jadi dipakai, mis. karena pekerjaannya ternyata sedang berjalan. */
export async function returnAiQuota(databaseUrl: string, userId: string): Promise<void> {
  await withUser(databaseUrl, userId, (tx) =>
    tx.execute(sql`
      update daily_usage set ai_requests = ai_requests - 1
      where owner_id = ${userId} and day = ${TODAY} and ai_requests > 0`),
  );
}
