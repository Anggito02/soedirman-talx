import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { z } from "zod";
import { WorkersAiJsonGenerator } from "@/lib/ai/workers-ai";
import { RestAiRunner } from "@/lib/ai/workers-ai-rest";
import { readAsUser } from "@/lib/db/client";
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
      `${name} belum diisi di .env.local. Set uji butuh DATABASE_URL, CLOUDFLARE_ACCOUNT_ID, dan CLOUDFLARE_API_TOKEN ` +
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

interface Row {
  id: string;
  judul: string;
  jenis: string;
  versiLama: string | null;
  lama: RubricScore | null;
  baru: RubricScore | null;
  ditulisUlang: boolean | null;
  nilaiManusia: number | null;
  galat: string | null;
}

async function main() {
  const args = process.argv.slice(2);
  const databaseUrl = env("DATABASE_URL");
  let set = fs.existsSync(SET_FILE) && !args.includes("--buat") ? setSchema.parse(JSON.parse(fs.readFileSync(SET_FILE, "utf8"))) : null;
  set ??= await buildSet(databaseUrl);
  if (args.includes("--buat")) return;
  const limitIndex = args.indexOf("--hanya");
  const items = limitIndex >= 0 ? set.rekaman.slice(0, Number(args[limitIndex + 1]) || 1) : set.rekaman;

  const generator = new WorkersAiJsonGenerator(new RestAiRunner(env("CLOUDFLARE_ACCOUNT_ID"), env("CLOUDFLARE_API_TOKEN")));
  const judge = async (layers: SummaryLayers, extracted: Array<{ partSeq: number; startMs: number; data: Extraction }>, transcript: Map<number, string>) => {
    const check = await generator.generate({ ...qualityPrompt({ parts: extracted, summary: layers, transcript }), schema: qualitySchema, maxTokens: 2000 });
    return scoreRubric(layers, check.data, coverageGaps(extracted, layers));
  };

  const rows: Row[] = [];
  for (const [index, item] of items.entries()) {
    console.log(`[${index + 1}/${items.length}] ${item.judul}`);
    const row: Row = { id: item.id, judul: item.judul, jenis: item.jenis, versiLama: null, lama: null, baru: null, ditulisUlang: null, nilaiManusia: null, galat: null };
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
        row.lama = await judge(storedLayers.data, extracted, transcript);
      }
      const fresh = await summarizeWithCheck(generator, {
        base: {
          sessionType: job.sessionType,
          title: job.title,
          durationText: formatTime(segments[segments.length - 1]?.endMs ?? 0),
          context: { summary: job.brainSummary },
          parts: extracted,
          prefs: job.prefs,
        },
        extracted,
        transcript,
        validSeqs: seqSet(segments),
      });
      row.ditulisUlang = fresh.rewritten;
      // Dinilai ulang dengan pemeriksa yang sama seperti summary tersimpan, supaya perbandingannya adil.
      row.baru = await judge(fresh.layers, extracted, transcript);
    } catch (cause) {
      row.galat = cause instanceof Error ? cause.message : String(cause);
      console.error(`  gagal: ${row.galat}`);
    }
    rows.push(row);
  }

  const lama = average(rows.flatMap((r) => (r.lama ? [r.lama.skor] : [])));
  const baru = average(rows.flatMap((r) => (r.baru ? [r.baru.skor] : [])));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const report = [
    `# Hasil set uji ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
    "",
    `Instruksi sekarang: \`${PROMPT_VERSION}\`. Skor rubrik 0–100 (docs/PLAN.md bagian 24).`,
    "",
    `**Rata-rata: summary tersimpan ${lama ?? "–"}, summary baru ${baru ?? "–"}.**`,
    "",
    "| Rekaman | Jenis | Versi lama | Skor lama | Skor baru | Tulis ulang | Nilai manusia |",
    "|---|---|---|---|---|---|---|",
    ...rows.map((r) =>
      [
        r.judul.replace(/\|/g, "/"),
        r.jenis,
        r.versiLama ?? "–",
        r.lama?.skor ?? "–",
        r.galat ? `galat: ${r.galat.slice(0, 60)}` : (r.baru?.skor ?? "–"),
        r.ditulisUlang === null ? "–" : r.ditulisUlang ? "ya" : "tidak",
        r.nilaiManusia === null ? "–" : r.nilaiManusia > 0 ? "Berguna" : "Kurang",
      ].join(" | "),
    ).map((line) => `| ${line} |`),
    "",
  ].join("\n");
  fs.mkdirSync(RESULT_DIR, { recursive: true });
  fs.writeFileSync(path.join(RESULT_DIR, `${stamp}.json`), `${JSON.stringify({ promptVersion: PROMPT_VERSION, rataLama: lama, rataBaru: baru, rows }, null, 2)}\n`);
  fs.writeFileSync(path.join(RESULT_DIR, `${stamp}.md`), report);
  console.log(`\n${report}\nHasil: ${path.relative(ROOT, path.join(RESULT_DIR, `${stamp}.md`))}`);
}

main().catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : cause);
  process.exit(1);
});
