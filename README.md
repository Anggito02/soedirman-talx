# Soedirman-Talx

Aplikasi web untuk merekam atau mengunggah sesi (kuliah, rapat, wawancara), lalu mengubahnya menjadi transkrip,
summary berlapis, mind map, peta konsep, dan peta pengetahuan per brain. Antarmuka dan summary berbahasa Indonesia.

## Yang bisa dilakukan

- Merekam langsung atau meng-upload file, sampai 4 jam per rekaman.
- Membuat transkrip berlabel pembicara, summary dengan rujukan menit rekaman, dan rekap suara.
- Menyunting mind map dan peta konsep.
- Mengumpulkan rekaman dalam brain pribadi atau brain bersama tim.
- Membagikan summary lewat link berbatas waktu.
- Halaman admin: superadmin dan admin per bidang mengelola aplikasi API dan pengguna.
- Open API untuk aplikasi lain: menghubungkan akun lewat OAuth 2.0, merekam lewat API v1, dan membaca intisari
  (Inti, poin kunci, mind map). Panduan pengembang di [docs/INTEGRASI-API.md](docs/INTEGRASI-API.md), spesifikasi di
  `/api/v1/openapi.json`.

## Cara kerjanya

```mermaid
flowchart LR
  audio["Rekam atau upload"] --> transkrip["Transkrip<br/>Deepgram, Whisper"]
  transkrip --> ekstraksi["Ekstraksi per bagian"]
  ekstraksi --> summary["Summary dan peta<br/>DeepSeek"]
  summary --> brain["Brain:<br/>summary dan peta gabungan"]
  summary --> link["Link berbagi"]
  summary --> rekap["Rekap suara<br/>Gemini"]
```

Pemrosesan berjalan di belakang sebagai Cloudflare Workflow, jadi halaman boleh ditutup setelah upload selesai.

## Dokumentasi

| Dokumen | Isi |
| --- | --- |
| [FSD](docs/FSD.md) | Apa yang dilakukan aplikasi: fitur, peran, status, dan batasnya |
| [Arsitektur](docs/ARSITEKTUR.md) | Bagian sistem, lapisan kode, modul, dan keamanan |
| [Alur](docs/ALUR.md) | Diagram urutan: merekam, pemrosesan, menyunting, berbagi |
| [Database](docs/DATABASE.md) | Diagram tabel, hak akses, dan cara mengubah skema |
| [API](docs/API.md) | Daftar rute API |
| [Panduan kode](docs/PANDUAN-KODE.md) | Urutan membaca, tempat mencari kode, dan cara menambah fitur |
| [Pemakaian AI](docs/PEMAKAIAN-AI.md) | Model AI di setiap tahap |
| [PLAN](docs/PLAN.md) | Rencana, keputusan pemilik, dan status terkini |

Semua dokumen lain terdaftar di [docs/README.md](docs/README.md).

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
| `node --env-file=.env.local scripts/bersihkan-data-uji.mjs` | Melihat sisa data tes database; tambahkan `--hapus` untuk menghapusnya. |
| `npm run test:e2e` | Tes alur utama di Chrome. |
| `npm run build` | Build produksi. |
| `npm run db:generate` | Membuat migrasi dari `src/lib/db/schema.ts`. |
| `npm run eval` | Mengukur mutu summary terhadap set uji. |
| `node --env-file=.env.local scripts/set-superadmin.mjs <email>` | Menjadikan satu akun superadmin (dijalankan pemilik). |

## Susunan kode

- `src/app/`: halaman dan rute API. Rute hanya memeriksa masukan dan menyusun balasan.
- `src/components/`: komponen antarmuka, dikelompokkan per bidang.
- `src/lib/<bidang>/`: aturan dan kueri per bidang (`recordings`, `brains`, `maps`, `share`, `quota`, `admin`, dan
  lainnya).
- `src/lib/ai/`: satu-satunya tempat memanggil penyedia AI.
- `src/lib/pipeline/`: pemrosesan rekaman, rekap, dan summary brain sebagai Workflow.
- `src/lib/db/`: skema, dan akses beridentitas lewat `withUser` (tulis) dan `readAsUser` (baca).
- `db/migrations/`: migrasi SQL. `tests/db/`: tes database. `e2e/`: tes browser.

## Git dan rilis

- Pengembangan di branch `fase-1`. `main` adalah produksi: Cloudflare men-deploy setiap push ke `main`.
- Merge ke `main` dengan fast-forward, setelah pemeriksaan siap rilis dan persetujuan pemilik proyek.
- GitHub Actions menjalankan pemeriksaan dan build di setiap push, tanpa rahasia. Tes database tetap dijalankan di
  laptop.
