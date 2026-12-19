# Soedirman-Talx

Aplikasi web untuk merekam atau mengunggah sesi (kuliah, rapat, wawancara), lalu mengubahnya menjadi transkrip,
summary berlapis, mind map, peta konsep, dan peta pengetahuan per brain. Antarmuka dan summary berbahasa Indonesia.

Rencana dan keputusan proyek ada di [docs/PLAN.md](docs/PLAN.md); pemakaian model AI per tahap di
[docs/PEMAKAIAN-AI.md](docs/PEMAKAIAN-AI.md).

## Teknologi

- Next.js App Router lewat [vinext](https://www.npmjs.com/package/vinext), React 19, Tailwind 4
- Cloudflare Workers, Workflows (pemrosesan rekaman), R2 (audio), Workers AI
- Neon Postgres dengan Row Level Security, Drizzle, Neon Auth
- Deepgram (transkripsi), DeepSeek (teks), Gemini (suara rekap)

## Menjalankan di laptop

1. Pasang Node.js sesuai `.node-version`, lalu `npm install`.
2. Salin `.env.example` menjadi `.env.local` dan isi nilainya. Berkas ini tidak boleh di-commit.
3. Login ke Cloudflare dengan `npx wrangler login` (untuk binding AI jarak jauh).
4. Jalankan `npm run dev`, lalu buka http://localhost:5173.

Server lokal memakai database dan jatah AI yang sama dengan produksi. Hapus lagi data uji yang dibuat.

## Perintah

| Perintah | Kegunaan |
| --- | --- |
| `npm run check` | Tipe, lint, dan tes unit. Wajib lulus sebelum commit. |
| `npm run test:db` | Tes hak akses dan kueri terhadap Neon (butuh `.env.local`). |
| `npm run test:e2e` | Tes alur utama di Chrome. |
| `npm run build` | Build produksi. |
| `npm run db:generate` | Membuat migrasi dari `src/lib/db/schema.ts`. |
| `npm run eval` | Mengukur mutu summary terhadap set uji. |

## Susunan kode

- `src/app/`: halaman dan rute API. Rute hanya memeriksa masukan dan menyusun balasan.
- `src/components/`: komponen antarmuka, dikelompokkan per bidang.
- `src/lib/<bidang>/`: aturan dan kueri per bidang (`recordings`, `brains`, `maps`, `share`, `quota`, dan lainnya).
- `src/lib/ai/`: satu-satunya tempat memanggil penyedia AI.
- `src/lib/pipeline/`: pemrosesan rekaman, rekap, dan summary brain sebagai Workflow.
- `src/lib/db/`: skema, dan akses beridentitas lewat `withUser` (tulis) dan `readAsUser` (baca).
- `db/migrations/`: migrasi SQL. `tests/db/`: tes database. `e2e/`: tes browser.

## Git dan rilis

- Pengembangan di branch `fase-1`. `main` adalah produksi: Cloudflare men-deploy setiap push ke `main`.
- Merge ke `main` dengan fast-forward, setelah pemeriksaan siap rilis dan persetujuan pemilik proyek.
- GitHub Actions menjalankan pemeriksaan dan build di setiap push, tanpa rahasia. Tes database tetap dijalankan di
  laptop.
