import { and, eq, sql } from "drizzle-orm";
import type { AiUsage, JsonGenerator } from "@/lib/ai/types";
import { withUser } from "@/lib/db/client";
import { summaries } from "@/lib/db/schema";
import { keepSupported } from "./postprocess";
import { formatPrompt, type FormatSessionType, type SessionType } from "./prompts";
import { khususSchema, selfTestSchema, tasksSchema, themesSchema, type Extraction, type Khusus, type SummaryLayers } from "./schemas";

/**
 * Tahap 6b: bagian khusus per jenis sesi (docs/PLAN.md bagian 23): uji pemahaman untuk pembelajaran, tema dan
 * kutipan untuk interview, pembagian tugas untuk rapat. Disusun sesudah summary dan disimpan di `layers.khusus`.
 */

export const hasFormat = (sessionType: SessionType): sessionType is FormatSessionType => sessionType !== "other";

const LIMITS = { ujiDiri: 6, tema: 6, kutipan: 3, perbedaan: 4, tugas: 15 } as const;

const normalized = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/** Butir tanpa sumber yang sah dibuang dan jumlahnya dibatasi. Hasil kosong tetap disimpan (tanda "sudah disusun"). */
export function cleanKhusus(khusus: Khusus, validSeqs: ReadonlySet<number>): Khusus {
  switch (khusus.jenis) {
    case "learning":
      return { jenis: "learning", ujiDiri: keepSupported(khusus.ujiDiri, validSeqs).slice(0, LIMITS.ujiDiri) };
    case "interview":
      return {
        jenis: "interview",
        // Tema tanpa kutipan bersumber dibuang: tema interview harus bertumpu pada ucapan narasumber.
        tema: khusus.tema
          .map((t) => ({ ...t, kutipan: keepSupported(t.kutipan, validSeqs).slice(0, LIMITS.kutipan) }))
          .filter((t) => t.kutipan.length > 0)
          .slice(0, LIMITS.tema),
        perbedaan: keepSupported(khusus.perbedaan, validSeqs).slice(0, LIMITS.perbedaan),
      };
    case "meeting": {
      const seen = new Set<string>();
      const tugas = keepSupported(khusus.tugas, validSeqs).filter((t) => {
        const key = `${normalized(t.apa)}|${normalized(t.siapa)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return { jenis: "meeting", tugas: tugas.slice(0, LIMITS.tugas) };
    }
  }
}

/** Bagian khusus kosong (model tidak menemukan apa pun yang bersumber). */
export function isEmptyKhusus(khusus: Khusus): boolean {
  switch (khusus.jenis) {
    case "learning":
      return khusus.ujiDiri.length === 0;
    case "interview":
      return khusus.tema.length === 0 && khusus.perbedaan.length === 0;
    case "meeting":
      return khusus.tugas.length === 0;
  }
}

export interface KhususInput {
  sessionType: FormatSessionType;
  title: string;
  parts: Array<{ partSeq: number; startMs: number; data: Extraction }>;
  summary: SummaryLayers;
  validSeqs: ReadonlySet<number>;
}

/** Satu panggilan AI; keluarannya divalidasi Zod sesuai jenis sesi, lalu dirapikan. */
export async function buildKhusus(
  generator: JsonGenerator,
  input: KhususInput,
): Promise<{ khusus: Khusus; model: string; usage: AiUsage }> {
  const prompt = formatPrompt(input);
  switch (input.sessionType) {
    case "learning": {
      const result = await generator.generate({ ...prompt, schema: selfTestSchema, maxTokens: 2500 });
      return { khusus: cleanKhusus({ jenis: "learning", ...result.data }, input.validSeqs), model: result.model, usage: result.usage };
    }
    case "interview": {
      const result = await generator.generate({ ...prompt, schema: themesSchema, maxTokens: 3500 });
      return { khusus: cleanKhusus({ jenis: "interview", ...result.data }, input.validSeqs), model: result.model, usage: result.usage };
    }
    case "meeting": {
      const result = await generator.generate({ ...prompt, schema: tasksSchema, maxTokens: 2500 });
      return { khusus: cleanKhusus({ jenis: "meeting", ...result.data }, input.validSeqs), model: result.model, usage: result.usage };
    }
  }
}

interface Target {
  recordingId: string;
  brainId: string;
}

/**
 * Penanda "sedang disusun" di `layers`, berisi waktu klaim. Mencegah dua permintaan serentak memanggil AI untuk
 * rekaman yang sama. Klaim yang lebih tua dari `CLAIM_TTL` dianggap macet dan boleh diambil alih.
 */
const CLAIM_KEY = "khususKlaim";
const CLAIM_TTL = sql.raw("interval '5 minutes'");

const sameSummary = (target: Target) =>
  and(eq(summaries.recordingId, target.recordingId), eq(summaries.brainId, target.brainId));
const hasNoKhusus = sql`not (${summaries.layers} ? 'khusus')`;

/** Mengklaim penyusunan bagian khusus secara atomik. `false` bila sudah ada, sedang disusun, atau bukan haknya. */
export async function claimKhusus(databaseUrl: string, userId: string, target: Target): Promise<boolean> {
  const claimed = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(summaries)
      .set({ layers: sql`${summaries.layers} || jsonb_build_object(${CLAIM_KEY}::text, now())` })
      .where(
        and(
          sameSummary(target),
          hasNoKhusus,
          sql`(not (${summaries.layers} ? ${CLAIM_KEY}::text)
               or (${summaries.layers} ->> ${CLAIM_KEY}::text)::timestamptz < now() - ${CLAIM_TTL})`,
        ),
      )
      .returning({ id: summaries.id }),
  );
  return claimed.length > 0;
}

/** Bagian khusus yang sudah tersimpan untuk summary itu, atau `null`. */
export async function loadKhusus(databaseUrl: string, userId: string, target: Target): Promise<Khusus | null> {
  const [row] = await withUser(databaseUrl, userId, (tx) =>
    tx
      .select({ khusus: sql<unknown>`${summaries.layers} -> 'khusus'` })
      .from(summaries)
      .where(sameSummary(target)),
  );
  const parsed = khususSchema.safeParse(row?.khusus);
  return parsed.success ? parsed.data : null;
}

/** Melepas klaim bila penyusunan gagal, supaya pemilik bisa langsung mencoba lagi. */
export async function releaseKhusus(databaseUrl: string, userId: string, target: Target): Promise<void> {
  await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(summaries)
      .set({ layers: sql`${summaries.layers} - ${CLAIM_KEY}::text` })
      .where(sameSummary(target)),
  );
}

/**
 * Menyimpan bagian khusus ke summary rekaman versi brain tersebut, tanpa menyentuh lapis lain, dan melepas klaim.
 * `onlyIfMissing`: hanya bila belum ada (rute untuk rekaman lama). `false` bila tidak ada baris yang berubah.
 */
export async function saveKhusus(
  databaseUrl: string,
  userId: string,
  target: Target,
  khusus: Khusus,
  { onlyIfMissing = false }: { onlyIfMissing?: boolean } = {},
): Promise<boolean> {
  const updated = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(summaries)
      .set({
        layers: sql`(${summaries.layers} - ${CLAIM_KEY}::text) || jsonb_build_object('khusus', ${JSON.stringify(khusus)}::jsonb)`,
      })
      .where(onlyIfMissing ? and(sameSummary(target), hasNoKhusus) : sameSummary(target))
      .returning({ id: summaries.id }),
  );
  return updated.length > 0;
}
