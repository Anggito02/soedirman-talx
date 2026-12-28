import type { GlossaryEntry } from "@/lib/glossary/store";
import { and, eq, sql } from "drizzle-orm";
import type { AiUsage, JsonGenerator } from "@/lib/ai/types";
import { readAsUser, withUser } from "@/lib/db/client";
import { summaries } from "@/lib/db/schema";
import { keepSupported } from "./postprocess";
import { formatPrompt, type FormatSessionType, type SessionType } from "./prompts";
import { z } from "zod";
import {
  KHUSUS_VERSION,
  khususSchema,
  selfTestSchema,
  tasksOutputSchema,
  themesOutputSchema,
  type Extraction,
  type Khusus,
  type SummaryLayers,
} from "./schemas";

/**
 * Tahap 6b: bagian khusus per jenis sesi (docs/PLAN.md bagian 23): uji pemahaman untuk pembelajaran, tema dan
 * kutipan untuk interview, pembagian tugas untuk rapat. Disusun sesudah summary dan disimpan di `layers.khusus`.
 */

export const hasFormat = (sessionType: SessionType): sessionType is FormatSessionType => sessionType !== "other";

const LIMITS = { ujiDiri: 6, tema: 6, kutipan: 3, perbedaan: 4, tugas: 15, contoh: 12, kode: 4, isu: 8, usulan: 5, alasan: 3, keputusan: 3 } as const;

/** Bagian khusus disusun sebelum mind map per jenis sesi (docs/PLAN.md bagian 33, potongan 3). */
export const needsKhususUpgrade = (khusus: Khusus) => (khusus.versi ?? 1) < KHUSUS_VERSION;

const normalized = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/** Butir tanpa sumber yang sah dibuang dan jumlahnya dibatasi. Hasil kosong tetap disimpan (tanda "sudah disusun"). */
export function cleanKhusus(khusus: Khusus, validSeqs: ReadonlySet<number>): Khusus {
  switch (khusus.jenis) {
    case "learning":
      return {
        jenis: "learning",
        versi: KHUSUS_VERSION,
        ujiDiri: keepSupported(khusus.ujiDiri, validSeqs).slice(0, LIMITS.ujiDiri),
        contoh: keepSupported(khusus.contoh ?? [], validSeqs).slice(0, LIMITS.contoh),
      };
    case "interview":
      return {
        jenis: "interview",
        versi: KHUSUS_VERSION,
        // Tema tanpa kutipan bersumber dibuang: tema interview harus bertumpu pada ucapan narasumber. Bila kutipan
        // tema kosong, kutipan dari kode-kodenya yang dipakai.
        tema: khusus.tema
          .map((t) => {
            const kode = (t.kode ?? [])
              .map((k) => ({ label: k.label, kutipan: keepSupported(k.kutipan, validSeqs).slice(0, LIMITS.kutipan) }))
              .filter((k) => k.kutipan.length > 0)
              .slice(0, LIMITS.kode);
            const own = keepSupported(t.kutipan, validSeqs);
            const fromCodes = kode.flatMap((k) => k.kutipan).filter((q, i, all) => all.findIndex((x) => x.teks === q.teks) === i);
            return { ...t, kutipan: (own.length > 0 ? own : fromCodes).slice(0, LIMITS.kutipan), kode };
          })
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
      // Isu tanpa sumber dibuang; usulan, alasan, dan keputusan di dalamnya juga harus bersumber.
      const isu = keepSupported(khusus.isu ?? [], validSeqs)
        .map((i) => ({
          ...i,
          usulan: keepSupported(i.usulan, validSeqs)
            .map((u) => ({
              ...u,
              pro: keepSupported(u.pro, validSeqs).slice(0, LIMITS.alasan),
              kontra: keepSupported(u.kontra, validSeqs).slice(0, LIMITS.alasan),
            }))
            .slice(0, LIMITS.usulan),
          keputusan: keepSupported(i.keputusan, validSeqs).slice(0, LIMITS.keputusan),
        }))
        .slice(0, LIMITS.isu);
      return { jenis: "meeting", versi: KHUSUS_VERSION, tugas: tugas.slice(0, LIMITS.tugas), isu };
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

/** Bagian khusus memuat bahan mind map per jenis sesi (isu rapat, kode interview, atau contoh pembelajaran). */
export function hasMindMapMaterial(khusus: Khusus): boolean {
  switch (khusus.jenis) {
    case "learning":
      return (khusus.contoh ?? []).length > 0;
    case "interview":
      return khusus.tema.some((t) => (t.kode ?? []).length > 0);
    case "meeting":
      return (khusus.isu ?? []).length > 0;
  }
}

/**
 * Penyusunan ulang bagian khusus lama: isi lama dipertahankan bila hasil baru kosong di bagian itu, supaya tabel
 * tugas, uji pemahaman, atau tema tidak hilang hanya karena kali ini model tidak menemukannya.
 */
export function keepOldContent(old: Khusus, fresh: Khusus): Khusus {
  if (old.jenis !== fresh.jenis) return fresh;
  switch (fresh.jenis) {
    case "learning": {
      const prev = old as Extract<Khusus, { jenis: "learning" }>;
      return { ...fresh, ujiDiri: fresh.ujiDiri.length > 0 ? fresh.ujiDiri : prev.ujiDiri };
    }
    case "interview": {
      const prev = old as Extract<Khusus, { jenis: "interview" }>;
      return {
        ...fresh,
        tema: fresh.tema.length > 0 ? fresh.tema : prev.tema,
        perbedaan: fresh.perbedaan.length > 0 ? fresh.perbedaan : prev.perbedaan,
      };
    }
    case "meeting": {
      const prev = old as Extract<Khusus, { jenis: "meeting" }>;
      return { ...fresh, tugas: fresh.tugas.length > 0 ? fresh.tugas : prev.tugas };
    }
  }
}

/** Rapat: daftar datar keluaran AI disusun menjadi pohon isu → usulan → alasan, dan keputusan per isu. */
export function nestMeeting(output: z.infer<typeof tasksOutputSchema>): Extract<Khusus, { jenis: "meeting" }> {
  const isu = output.isu.map((issue, i) => ({
    ...issue,
    usulan: output.usulan
      .map((u, index) => ({ u, number: index + 1 }))
      .filter(({ u }) => u.isu === i + 1)
      .map(({ u, number }) => ({
        teks: u.teks,
        oleh: u.oleh,
        sumber: u.sumber,
        pro: output.alasan.filter((a) => a.usulan === number && a.jenis === "pro").map((a) => ({ teks: a.teks, sumber: a.sumber })),
        kontra: output.alasan.filter((a) => a.usulan === number && a.jenis === "kontra").map((a) => ({ teks: a.teks, sumber: a.sumber })),
      })),
    keputusan: output.keputusan.filter((k) => k.isu === i + 1).map((k) => ({ teks: k.teks, sumber: k.sumber })),
  }));
  return { jenis: "meeting", tugas: output.tugas, isu };
}

/** Interview: daftar kode keluaran AI ditempelkan ke tema yang dirujuknya. */
export function nestThemes(output: z.infer<typeof themesOutputSchema>): Extract<Khusus, { jenis: "interview" }> {
  return {
    jenis: "interview",
    tema: output.tema.map((theme, i) => ({
      ...theme,
      kode: output.kode.filter((k) => k.tema === i + 1).map((k) => ({ label: k.label, kutipan: k.kutipan })),
    })),
    perbedaan: output.perbedaan,
  };
}

export interface KhususInput {
  sessionType: FormatSessionType;
  title: string;
  parts: Array<{ partSeq: number; startMs: number; data: Extraction }>;
  summary: SummaryLayers;
  validSeqs: ReadonlySet<number>;
  kamus?: readonly GlossaryEntry[];
}

/** Satu panggilan AI; keluarannya divalidasi Zod sesuai jenis sesi, lalu dirapikan. */
export async function buildKhusus(
  generator: JsonGenerator,
  input: KhususInput,
): Promise<{ khusus: Khusus; model: string; usage: AiUsage }> {
  const prompt = formatPrompt(input);
  switch (input.sessionType) {
    case "learning": {
      const result = await generator.generate({ ...prompt, schema: selfTestSchema, maxTokens: 3200 });
      return { khusus: cleanKhusus({ jenis: "learning", ...result.data }, input.validSeqs), model: result.model, usage: result.usage };
    }
    case "interview": {
      const result = await generator.generate({ ...prompt, schema: themesOutputSchema, maxTokens: 4500 });
      return { khusus: cleanKhusus(nestThemes(result.data), input.validSeqs), model: result.model, usage: result.usage };
    }
    case "meeting": {
      const result = await generator.generate({ ...prompt, schema: tasksOutputSchema, maxTokens: 4000 });
      return { khusus: cleanKhusus(nestMeeting(result.data), input.validSeqs), model: result.model, usage: result.usage };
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
/**
 * Penanda waktu percobaan penyusunan ulang yang tidak menghasilkan bahan mind map (docs/PLAN.md bagian 33). Percobaan
 * berikutnya baru boleh setelah `RETRY_COOLDOWN`, supaya pengulangan tidak menghabiskan jatah AI harian bersama.
 */
const TRIED_KEY = "khususCoba";
export const RETRY_COOLDOWN_MINUTES = 10;
const RETRY_COOLDOWN = sql.raw(`interval '${RETRY_COOLDOWN_MINUTES} minutes'`);
const notCoolingDown = sql`(not (${summaries.layers} ? ${TRIED_KEY}::text)
  or (${summaries.layers} ->> ${TRIED_KEY}::text)::timestamptz < now() - ${RETRY_COOLDOWN})`;

/** Waktu percobaan tanpa hasil terakhir masih dalam jeda (dibaca dari `layers` summary). */
export function inRetryCooldown(layers: unknown, now = Date.now()): boolean {
  if (!layers || typeof layers !== "object" || !(TRIED_KEY in layers)) return false;
  const value = (layers as Record<string, unknown>)[TRIED_KEY];
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(at) && now - at < RETRY_COOLDOWN_MINUTES * 60_000;
}

const sameSummary = (target: Target) =>
  and(eq(summaries.recordingId, target.recordingId), eq(summaries.brainId, target.brainId));
/** Belum ada bagian khusus, atau bagian khusus lama tanpa bahan mind map per jenis sesi (bagian 33, potongan 3). */
const missingOrOutdated = sql`(not (${summaries.layers} ? 'khusus')
  or coalesce((${summaries.layers} -> 'khusus' ->> 'versi')::int, 1) < ${KHUSUS_VERSION})`;

/**
 * Mengklaim penyusunan bagian khusus secara atomik. `false` bila sudah ada (dan sudah versi terbaru), sedang
 * disusun, atau bukan haknya.
 */
export async function claimKhusus(databaseUrl: string, userId: string, target: Target): Promise<boolean> {
  const claimed = await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(summaries)
      .set({ layers: sql`${summaries.layers} || jsonb_build_object(${CLAIM_KEY}::text, now())` })
      .where(
        and(
          sameSummary(target),
          missingOrOutdated,
          notCoolingDown,
          sql`(not (${summaries.layers} ? ${CLAIM_KEY}::text)
               or (${summaries.layers} ->> ${CLAIM_KEY}::text)::timestamptz < now() - ${CLAIM_TTL})`,
        ),
      )
      .returning({ id: summaries.id }),
  );
  return claimed.length > 0;
}

/** Semua lapis summary itu apa adanya (belum divalidasi), atau `undefined` bila belum ada. */
export async function readSummaryLayers(databaseUrl: string, userId: string, target: Target): Promise<unknown> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (q) => q`select layers from summaries where recording_id = ${target.recordingId} and brain_id = ${target.brainId}`,
  );
  return z.array(z.object({ layers: z.unknown() })).parse(rows)[0]?.layers;
}

/** Bagian khusus yang sudah tersimpan untuk summary itu, atau `null`. */
export async function loadKhusus(databaseUrl: string, userId: string, target: Target): Promise<Khusus | null> {
  const rows = await readAsUser(
    databaseUrl,
    userId,
    (q) => q`select layers -> 'khusus' as khusus from summaries
             where recording_id = ${target.recordingId} and brain_id = ${target.brainId}`,
  );
  const parsed = khususSchema.safeParse(z.array(z.object({ khusus: z.unknown() })).parse(rows)[0]?.khusus);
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
 * Melepas klaim setelah penyusunan ulang yang tidak menghasilkan bahan mind map, sekaligus mencatat waktunya: percobaan
 * berikutnya ditolak sampai jedanya lewat.
 */
export async function releaseKhususWithCooldown(databaseUrl: string, userId: string, target: Target): Promise<void> {
  await withUser(databaseUrl, userId, (tx) =>
    tx
      .update(summaries)
      .set({ layers: sql`(${summaries.layers} - ${CLAIM_KEY}::text) || jsonb_build_object(${TRIED_KEY}::text, now())` })
      .where(sameSummary(target)),
  );
}

/**
 * Menyimpan bagian khusus ke summary rekaman versi brain tersebut, tanpa menyentuh lapis lain, dan melepas klaim.
 * `onlyIfMissing`: hanya bila belum ada atau masih versi lama (rute untuk rekaman lama). `false` bila tidak ada baris
 * yang berubah.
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
        layers: sql`(${summaries.layers} - ${CLAIM_KEY}::text - ${TRIED_KEY}::text) || jsonb_build_object('khusus', ${JSON.stringify(khusus)}::jsonb)`,
      })
      .where(onlyIfMissing ? and(sameSummary(target), missingOrOutdated) : sameSummary(target))
      .returning({ id: summaries.id }),
  );
  return updated.length > 0;
}
