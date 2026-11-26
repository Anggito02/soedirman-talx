import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { z } from "zod";
import type { JsonGenerator } from "@/lib/ai/types";
import { WorkersAiJsonGenerator } from "@/lib/ai/workers-ai";
import { RestAiRunner } from "@/lib/ai/workers-ai-rest";
import { readAsUser } from "@/lib/db/client";
import { scoreNovak, type NovakScore } from "@/lib/evals/novak";
import { average, scoreRubric, type RubricScore } from "@/lib/evals/rubric";
import { formatTime } from "@/lib/pipeline/parts";
import { coverageGaps } from "@/lib/pipeline/postprocess";
import { PROMPT_VERSION, qualityPrompt } from "@/lib/pipeline/prompts";
import { qualitySchema, summarySchema, type Extraction, type SummaryLayers } from "@/lib/pipeline/schemas";
import { loadExtractions, loadJob, loadSegments, seqSet } from "@/lib/pipeline/store";
import { summarizeWithCheck } from "@/lib/pipeline/summarize";

/**
 * Set uji (docs/PLAN.md bagian 24). Menyusun ulang summary rekaman di set uji dengan instruksi AI yang sekarang, lalu
 * menilai summary tersimpan dan summary baru dengan pemeriksa yang sama. Tidak menulis apa pun ke database.
 *
 *   npm run eval              jalankan set uji
 *   npm run eval -- --buat    buat ulang daftar set uji dari rekaman yang selesai (minimal 1 menit)
 *   npm run eval -- --hanya 3 hanya 3 rekaman pertama (untuk mencoba)
 *   npm run eval -- --ulang 3 tiap rekaman dijalankan 3 kali (maks 5) lalu dirata-rata; hasil AI berubah-ubah
 *   npm run eval -- --judul mk hanya rekaman yang judulnya memuat "mk"
 *   npm run eval -- --maks-neuron 6000  batas pemakaian satu jalan (bawaan 4000; jatah gratis 10.000/hari)
 *   npm run eval -- --contoh-peta  summary baru memakai contoh peta konsep (few-shot, bagian 33 potongan 4)
 *
 * Selain skor rubrik, laporan memuat skor struktur Novak peta konsep dan persentase konsep yang disebut di transkrip.
 */

const ROOT = path.resolve(import.meta.dirname, "..");
const SET_FILE = path.join(ROOT, "evals", "set-uji.json");
const RESULT_DIR = path.join(ROOT, "evals", "hasil-set-uji");
const MIN_DURATION_MS = 60_000;

const setSchema = z.object({
  dibuat: z.string(),
  rekaman: z.array(z.object({ id: z.string(), ownerId: z.string(), judul: z.string(), jenis: z.string(), durasiMs: z.number() })),
});
type TestSet = z.infer<typeof setSchema>;

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(
      `${name} belum diisi di .env.local. Set uji butuh DATABASE_URL, SET_UJI_CF_ACCOUNT_ID, dan SET_UJI_CF_API_TOKEN ` +
        "(token API Cloudflare dengan izin Workers AI). Lihat docs/PLAN.md bagian 24.",
    );
    process.exit(1);
  }
  return value;
}

async function buildSet(databaseUrl: string): Promise<TestSet> {
  // Koneksi pemilik database: daftar rekaman lintas akun, hanya untuk menyusun daftar.
  const rows = await neon(databaseUrl)`select id, owner_id, title, session_type, duration_ms from recordings
    where status = 'done' and duration_ms >= ${MIN_DURATION_MS} order by recorded_at`;
  const set: TestSet = {
    dibuat: new Date().toISOString(),
    rekaman: z
      .array(z.object({ id: z.string(), owner_id: z.string(), title: z.string(), session_type: z.string(), duration_ms: z.number() }))
      .parse(rows)
      .map((r) => ({ id: r.id, ownerId: r.owner_id, judul: r.title, jenis: r.session_type, durasiMs: r.duration_ms })),
  };
  fs.mkdirSync(path.dirname(SET_FILE), { recursive: true });
  fs.writeFileSync(SET_FILE, `${JSON.stringify(set, null, 2)}\n`);
  console.log(`Set uji dibuat: ${set.rekaman.length} rekaman → ${path.relative(ROOT, SET_FILE)}`);
  return set;
}

interface Judged {
  score: RubricScore;
  novak: NovakScore;
  /** Masalah dari pemeriksa AI dan celah kelengkapan pasti, untuk menelusuri penyebab skor rendah. */
  masalah: Array<{ jenis: string; butir: string; alasan: string }>;
}

interface Row {
  id: string;
  judul: string;
  jenis: string;
  durasiMs: number;
  versiLama: string | null;
  /** Rata-rata skor dari semua jalan; `null` bila tidak ada. */
  lama: number | null;
  baru: number | null;
  runsLama: Judged[];
  runsBaru: Array<Judged & { ditulisUlang: boolean }>;
  nilaiManusia: number | null;
  galat: string | null;
  /** Jalan summary baru yang gagal (mis. keluaran model tidak sesuai bentuk), dengan penyebabnya. */
  gagalBaru: string[];
}

/** Jatah Workers AI habis (mis. jatah gratis harian): jalan berikutnya pasti gagal juga, jadi skrip berhenti. */
const QUOTA_EXHAUSTED = /\b429\b.*(daily free allocation|neurons)|BATAS_PEMAKAIAN/i;
/** Batas neuron bawaan per jalan set uji: sisa jatah harian tetap cukup untuk aplikasi. */
const DEFAULT_MAX_NEURONS = 4000;
/** Berhenti setelah sekian galat 429 beruntun, walau bunyi pesannya berubah. */
const MAX_RATE_LIMITED = 3;

/** Pesan galat beserta penyebabnya (galat Zod atau penyedia), dipotong supaya laporan tetap terbaca. */
function describe(cause: unknown): string {
  const parts: string[] = [];
  for (let current: unknown = cause; current instanceof Error && parts.length < 3; current = current.cause) parts.push(current.message);
  return (parts.length ? parts.join(" ← ") : String(cause)).replace(/\s+/g, " ").slice(0, 400);
}

function option(args: string[], name: string): string | null {
  const index = args.indexOf(name);
  return index >= 0 ? (args[index + 1] ?? null) : null;
}

const range = (values: number[]) => (values.length > 1 ? ` (${Math.min(...values)}–${Math.max(...values)})` : "");

async function main() {
  const args = process.argv.slice(2);
  const databaseUrl = env("DATABASE_URL");
  let set = fs.existsSync(SET_FILE) && !args.includes("--buat") ? setSchema.parse(JSON.parse(fs.readFileSync(SET_FILE, "utf8"))) : null;
  set ??= await buildSet(databaseUrl);
  if (args.includes("--buat")) return;
  const title = option(args, "--judul")?.toLowerCase();
  let items = title ? set.rekaman.filter((r) => r.judul.toLowerCase().includes(title)) : set.rekaman;
  const limit = Number(option(args, "--hanya"));
  if (limit > 0) items = items.slice(0, limit);
  const repeats = Math.min(Math.max(Number(option(args, "--ulang")) || 1, 1), 5);
  const petaContoh = args.includes("--contoh-peta");
  if (items.length === 0) {
    console.error("Tidak ada rekaman yang cocok di set uji.");
    process.exit(1);
  }

  // Nama khusus, bukan CLOUDFLARE_*: alat Cloudflare (dev server) membaca .env.local dan akan memakai token itu untuk
  // login, padahal token ini hanya berizin Workers AI, sehingga dev server gagal menyala.
  const inner = new WorkersAiJsonGenerator(new RestAiRunner(env("SET_UJI_CF_ACCOUNT_ID"), env("SET_UJI_CF_API_TOKEN")));
  // Pemakaian dihitung supaya biaya satu jalan diketahui; jatah Workers AI dipakai bersama aplikasi produksi.
  const meter = { calls: 0, neurons: 0, inputTokens: 0, outputTokens: 0 };
  const maxOption = option(args, "--maks-neuron");
  const maxNeurons = maxOption === null ? DEFAULT_MAX_NEURONS : Number(maxOption);
  if (!Number.isFinite(maxNeurons) || maxNeurons <= 0) {
    console.error("--maks-neuron harus angka lebih dari 0.");
    process.exit(1);
  }
  let rateLimited = 0;
  const generator: JsonGenerator = {
    async generate(request) {
      if (meter.neurons >= maxNeurons) {
        throw new Error(`BATAS_PEMAKAIAN: ${Math.round(meter.neurons)} neuron sudah terpakai (batas ${maxNeurons}; ubah dengan --maks-neuron).`);
      }
      meter.calls++;
      const result = await inner.generate(request).catch((cause: unknown) => {
        if (!/\b429\b/.test(describe(cause))) rateLimited = 0;
        else if (++rateLimited >= MAX_RATE_LIMITED) {
          throw new Error(`BATAS_PEMAKAIAN: ${MAX_RATE_LIMITED} kali beruntun ditolak 429 oleh Workers AI.`, { cause });
        }
        throw cause;
      });
      rateLimited = 0;
      meter.neurons += result.usage.neurons ?? 0;
      meter.inputTokens += result.usage.inputTokens ?? 0;
      meter.outputTokens += result.usage.outputTokens ?? 0;
      return result;
    },
  };
  const judge = async (
    layers: SummaryLayers,
    extracted: Array<{ partSeq: number; startMs: number; data: Extraction }>,
    transcript: Map<number, string>,
  ): Promise<Judged> => {
    const check = await generator.generate({ ...qualityPrompt({ parts: extracted, summary: layers, transcript }), schema: qualitySchema, maxTokens: 2000 });
    const gaps = coverageGaps(extracted, layers);
    return { score: scoreRubric(layers, check.data, gaps), novak: scoreNovak(layers.peta, transcript), masalah: [...check.data.masalah, ...gaps] };
  };

  const rows: Row[] = [];
  for (const [index, item] of items.entries()) {
    console.log(`[${index + 1}/${items.length}] ${item.judul}${repeats > 1 ? ` (${repeats} kali)` : ""}`);
    const row: Row = {
      id: item.id,
      judul: item.judul,
      jenis: item.jenis,
      durasiMs: item.durasiMs,
      versiLama: null,
      lama: null,
      baru: null,
      runsLama: [],
      runsBaru: [],
      nilaiManusia: null,
      galat: null,
      gagalBaru: [],
    };
    try {
      const [job, extracted, segments] = await Promise.all([
        loadJob(databaseUrl, item.ownerId, item.id),
        loadExtractions(databaseUrl, item.ownerId, item.id),
        loadSegments(databaseUrl, item.ownerId, item.id),
      ]);
      const transcript = new Map(segments.map((s) => [s.seq, s.text]));
      const [stored] = z
        .array(z.object({ layers: z.unknown(), quality: z.unknown() }))
        .parse(await readAsUser(databaseUrl, item.ownerId, (sql) => sql`select layers, quality from summaries where recording_id = ${item.id} and brain_id = ${job.mainBrainId}`));
      const [rating] = z
        .array(z.object({ rating: z.number() }))
        .parse(await readAsUser(databaseUrl, item.ownerId, (sql) => sql`select rating from feedback where recording_id = ${item.id} order by updated_at desc limit 1`));
      row.nilaiManusia = rating?.rating ?? null;
      const storedLayers = stored ? summarySchema.safeParse(stored.layers) : null;
      if (storedLayers?.success) {
        row.versiLama = z.object({ promptVersion: z.string() }).safeParse(stored?.quality).data?.promptVersion ?? "tidak tercatat";
      }

      for (let run = 0; run < repeats; run++) {
        // Summary tersimpan tetap sama; yang diulang hanya pemeriksaannya, karena pemeriksa AI juga berubah-ubah.
        // Pemeriksaan yang gagal (mis. jawaban model tidak sesuai bentuk) dilewati, tidak menghentikan rekaman ini.
        if (storedLayers?.success) {
          const judged = await judge(storedLayers.data, extracted, transcript).catch((cause: unknown) => {
            if (QUOTA_EXHAUSTED.test(describe(cause))) throw cause;
            console.error(`  pemeriksaan summary tersimpan, jalan ${run + 1}, gagal: ${describe(cause)}`);
            return null;
          });
          if (judged) row.runsLama.push(judged);
        }
        const fresh = await summarizeWithCheck(generator, {
          base: {
            sessionType: job.sessionType,
            title: job.title,
            durationText: formatTime(segments[segments.length - 1]?.endMs ?? 0),
            context: { summary: job.brainSummary },
            parts: extracted,
            prefs: job.prefs,
            petaContoh,
          },
          extracted,
          transcript,
          validSeqs: seqSet(segments),
        }).catch((cause: unknown) => {
          row.gagalBaru.push(describe(cause));
          console.error(`  jalan ${run + 1} gagal: ${describe(cause)}`);
          return null;
        });
        if (!fresh) {
          if (QUOTA_EXHAUSTED.test(row.gagalBaru.at(-1) ?? "")) throw new Error(row.gagalBaru.at(-1));
          continue;
        }
        // Dinilai ulang dengan pemeriksa yang sama seperti summary tersimpan, supaya perbandingannya adil.
        const judged = await judge(fresh.layers, extracted, transcript).catch((cause: unknown) => {
          if (QUOTA_EXHAUSTED.test(describe(cause))) throw cause;
          row.gagalBaru.push(describe(cause));
          console.error(`  pemeriksaan summary baru, jalan ${run + 1}, gagal: ${describe(cause)}`);
          return null;
        });
        if (judged) row.runsBaru.push({ ...judged, ditulisUlang: fresh.rewritten });
      }
    } catch (cause) {
      row.galat = describe(cause);
      console.error(`  gagal: ${row.galat}`);
      if (QUOTA_EXHAUSTED.test(row.galat)) {
        console.error("Batas pemakaian tercapai atau jatah Workers AI habis; set uji dihentikan.");
        row.lama = average(row.runsLama.map((r) => r.score.skor));
        row.baru = average(row.runsBaru.map((r) => r.score.skor));
        rows.push(row);
        break;
      }
    }
    row.lama = average(row.runsLama.map((r) => r.score.skor));
    row.baru = average(row.runsBaru.map((r) => r.score.skor));
    rows.push(row);
  }

  const lama = average(rows.flatMap((r) => (r.lama === null ? [] : [r.lama])));
  const baru = average(rows.flatMap((r) => (r.baru === null ? [] : [r.baru])));
  // Struktur peta: summary tersimpan diulang pemeriksaannya saja, jadi petanya sama di setiap jalan (ambil satu).
  const novakOf = (runs: Judged[]) => runs.map((r) => r.novak);
  const novakLama = rows.flatMap((r) => novakOf(r.runsLama).slice(0, 1));
  const novakBaru = rows.flatMap((r) => novakOf(r.runsBaru));
  const avgOf = (list: NovakScore[], pick: (n: NovakScore) => number | null) => average(list.flatMap((n) => (pick(n) === null ? [] : [pick(n)!])));
  const novakLine = (label: string, list: NovakScore[]) =>
    `| ${label} | ${avgOf(list, (n) => n.skor) ?? "–"} | ${avgOf(list, (n) => n.konsep) ?? "–"} | ${avgOf(list, (n) => n.proposisi) ?? "–"} | ` +
    `${avgOf(list, (n) => n.tingkat) ?? "–"} | ${avgOf(list, (n) => n.cabang) ?? "–"} | ${avgOf(list, (n) => n.garisSilang) ?? "–"} | ${avgOf(list, (n) => n.ditemukan) ?? "–"}% |`;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const report = [
    `# Hasil set uji ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
    "",
    `Instruksi sekarang: \`${PROMPT_VERSION}\`${petaContoh ? " dengan contoh peta konsep (--contoh-peta)" : ""}. Skor rubrik 0–100` +
      ` (docs/PLAN.md bagian 24), ${repeats} kali jalan per rekaman (rata-rata; rentang dalam kurung).`,
    "",
    `**Rata-rata: summary tersimpan ${lama ?? "–"}, summary baru ${baru ?? "–"}.**`,
    "",
    `Pemakaian: ${meter.calls} panggilan AI, ${meter.inputTokens} token masuk, ${meter.outputTokens} token keluar` +
      (meter.neurons ? `, ${Math.round(meter.neurons)} neuron.` : "."),
    "",
    "Struktur peta konsep summary (rata-rata; skor Novak = proposisi + 5 × tingkat + cabang + 10 × garis silang):",
    "",
    "| Summary | Skor Novak | Konsep | Proposisi | Tingkat | Cabang | Garis silang | Konsep disebut di transkrip |",
    "|---|---|---|---|---|---|---|---|",
    novakLine("Tersimpan", novakLama),
    novakLine("Baru", novakBaru),
    "",
    "| Rekaman | Jenis | Durasi | Versi lama | Skor lama | Skor baru | Tulis ulang | Gagal | Nilai manusia |",
    "|---|---|---|---|---|---|---|---|---|",
    ...rows
      .map((r) =>
        [
          r.judul.replace(/\|/g, "/"),
          r.jenis,
          formatTime(r.durasiMs),
          r.versiLama ?? "–",
          r.lama === null ? "–" : `${r.lama}${range(r.runsLama.map((x) => x.score.skor))}`,
          r.galat ? `galat: ${r.galat.slice(0, 60)}` : r.baru === null ? "–" : `${r.baru}${range(r.runsBaru.map((x) => x.score.skor))}`,
          r.runsBaru.length ? `${r.runsBaru.filter((x) => x.ditulisUlang).length}/${r.runsBaru.length}` : "–",
          r.gagalBaru.length ? `${r.gagalBaru.length}/${repeats}` : "0",
          r.nilaiManusia === null ? "–" : r.nilaiManusia > 0 ? "Berguna" : "Kurang",
        ].join(" | "),
      )
      .map((line) => `| ${line} |`),
    "",
  ].join("\n");
  fs.mkdirSync(RESULT_DIR, { recursive: true });
  fs.writeFileSync(path.join(RESULT_DIR, `${stamp}.json`), `${JSON.stringify({ promptVersion: PROMPT_VERSION, petaContoh, repeats, rataLama: lama, rataBaru: baru, pemakaian: meter, rows }, null, 2)}\n`);
  fs.writeFileSync(path.join(RESULT_DIR, `${stamp}.md`), report);
  console.log(`\n${report}\nHasil: ${path.relative(ROOT, path.join(RESULT_DIR, `${stamp}.md`))}`);
}

main().catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : cause);
  process.exit(1);
});
