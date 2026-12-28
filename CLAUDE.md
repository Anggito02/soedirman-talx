<!-- project-kit:base:start -->
## Perlengkapan Claude (project-kit)

- Agent review ada di `.claude/agents/` (dari ECC, lisensi MIT di `.claude/ECC-LICENSE.txt`). Agent review hanya membaca & melapor.
- Sebelum push ke branch utama/deploy dan di akhir setiap fase: jalankan skill `release-gate` → `docs/RELEASE_REPORT.md`.
- Jangan pernah membuka, mencetak, atau meng-commit file rahasia (`.env*`, kunci, data pribadi).
<!-- project-kit:base:end -->

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- Run `graphify update .` once when a feature or fix is finished (before its commit), not after every file edit. See "graphify per fitur" below.
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

## Proyek: Soedirman-Talx

Web app perekam sesi yang menghasilkan transkrip, summary berlapis, dan peta pengetahuan per brain.
Rencana lengkap ada di `docs/PLAN.md` dan menjadi acuan utama; baca bagian yang relevan sebelum mengerjakan fitur.

- Bahasa antarmuka dan summary: bahasa Indonesia.
- Fase dikerjakan berurutan sesuai `docs/PLAN.md` bagian 14. Fase ditutup setelah "Selesai jika" terpenuhi dan `release-gate` GO.
- Semua panggilan AI lewat `src/lib/ai/`; keluaran AI divalidasi Zod sebelum disimpan.
- **Pemakaian AI** (rincian per tahap di `docs/PEMAKAIAN-AI.md`; perbarui berkas itu bila model atau tahap AI berubah):
  - Deepgram `nova-3`: transkripsi bahasa Indonesia dengan pemisahan pembicara (`DEEPGRAM_API_KEY`);
  - Workers AI `whisper-large-v3-turbo`: transkripsi bahasa Jawa dan Sunda, atau semua bahasa bila kunci Deepgram
    kosong;
  - DeepSeek `deepseek-chat` (`DEEPSEEK_API_KEY`, berbayar, disetujui pemilik): semua pekerjaan teks (ekstraksi,
    summary dan pemeriksaan mutunya, mind map/bagian khusus, ringkasan pembicara, naskah rekap, peta brain, saran
    koneksi), lewat `textGenerator(env)` di `src/lib/ai/text.ts`;
  - DeepSeek `deepseek-reasoner` lewat `reasoner(env)`: langkah analisis summary brain (teks bebas, PLAN bagian 43);
  - Workers AI `gemma-sea-lion-v4-27b-it`: cadangan model teks bila DeepSeek gagal atau kuncinya kosong;
  - Workers AI `bge-m3`: embedding untuk menyatukan konsep brain dan saran koneksi;
  - Gemini `gemini-3.8-flash-tts`: suara rekap audio (`GEMINI_API_KEY`).
- Setiap tabel baru wajib punya Row Level Security dan tesnya (aturan di `docs/PLAN.md` bagian 6).
- Tabel baru tidak otomatis bisa diakses aplikasi: migrasinya harus memberi `GRANT` ke peran `app_user`. Kueri pengguna hanya lewat `withUser` (tulis) atau `readAsUser` (baca cepat lewat HTTP) di `src/lib/db/client.ts`; keduanya berpindah ke `app_user` dan menyetel `app.user_id`.
- Tes: `npm run check` (tipe, lint, unit) dan `npm run test:db` (hak akses terhadap Neon, butuh `.env.local`).
- Kalau keputusan berubah, perbarui `docs/PLAN.md` dulu, baru kodenya.
- Status terkini dan langkah berikutnya ada di `docs/PLAN.md` bagian 0. Perbarui bagian itu setiap kali menutup
  pekerjaan.

## Cara kerja dengan pemilik proyek

Disepakati selama pengembangan; berlaku untuk akun atau model mana pun yang melanjutkan proyek ini.

- **Bahasa:** balas dan tulis dokumen dalam bahasa Indonesia.
- **Fitur baru:**
  - bahas lewat tanya jawab dulu, sampai pilihan-pilihannya diputuskan pemilik;
  - tulis hasilnya di `docs/PLAN.md`;
  - baru setelah itu kerjakan kodenya.
- **Git:**
  - kerja di branch `fase-1`, commit dan push langsung tanpa PR;
  - `main` adalah produksi: Cloudflare men-deploy setiap push ke `main`;
  - merge ke `main` dengan fast-forward (`git push origin HEAD:main`), hanya setelah pemilik mengizinkan secara
    eksplisit setiap kali, dan setelah `release-gate`;
  - izin untuk satu merge tidak berlaku untuk merge berikutnya.
- **Temuan release-gate:** jangan diperbaiki tanpa persetujuan pemilik. Laporkan dulu, lalu tanyakan.
- **Rahasia:**
  - `.env.local` tidak boleh dibaca, dicetak, atau dikutip;
  - menjalankan perintah dengan `node --env-file=.env.local …` boleh;
  - `.env.example` boleh dibaca.
- **Login:** login ke aplikasi, Cloudflare, dan Neon dilakukan pemilik sendiri. Jangan pernah logout dari akun
  pemilik.
- **Alat:** jangan memasang alat global baru (mis. `gh`) tanpa izin.
- **Biaya:** tetap di paket gratis (Cloudflare Workers, Workers AI, Gemini) selama fase testing. Jangan menyarankan
  paket berbayar sebagai solusi. Pengecualian yang disetujui pemilik: API DeepSeek untuk model teks (PLAN bagian 37).
- **Setelah mengubah kode:**
  - jalankan `npm run check`;
  - jalankan `npm run test:db` bila menyentuh database;
  - untuk perubahan tampilan, uji di browser (`.claude/launch.json`, nama `dev`);
  - perbarui dokumen yang terpengaruh (lihat "Dokumentasi wajib setiap perubahan").
- **Tanda pemuatan wajib** (PLAN bagian 42): setiap halaman baru punya `loading.tsx` dengan kerangka (`Skeleton`) yang
  bentuknya mengikuti halaman dan `LoadingAnnouncement`; setiap tombol yang menunggu server menampilkan `Spinner` dan
  dinonaktifkan; tautan bergaya tombol memakai `LinkPending`; pindah halaman lewat `router.push` didahului
  `startNavigationProgress()`. Uji di browser bahwa klik selalu langsung terlihat ditanggapi. Pengecualian: halaman
  yang mengalihkan dari `page.tsx` (mis. `/oauth/authorize`) tidak boleh punya `loading.tsx`, karena pengalihan HTTP 307
  berubah menjadi halaman 200; tautan unduhan memakai atribut `download`.
- **Dokumentasi wajib setiap perubahan** (seperti tim developer profesional; dokumen ikut dalam commit yang sama
  dengan kodenya, tidak boleh menyusul):
  - keputusan dan rancangan: `docs/PLAN.md` dulu, sebelum kode; status di bagian 0 setiap menutup pekerjaan;
  - fitur, batas, peran, atau status yang tampak bagi pengguna: `docs/FSD.md` (nomor FR baru bila perlu);
  - rute API baru atau berubah: `docs/API.md`; untuk Open API (OAuth dan `/api/v1`) juga `docs/INTEGRASI-API.md` dan
    `src/lib/api-v1/openapi.ts`;
  - tabel, kolom, fungsi database, atau hak akses: `docs/DATABASE.md` (termasuk diagram ER);
  - alur di balik tombol atau tahap pemrosesan: `docs/ALUR.md`;
  - modul, lapisan, atau aturan keamanan baru: `docs/ARSITEKTUR.md`;
  - kemampuan utama, perintah, atau susunan kode: `README.md`;
  - model atau tahap AI: `docs/PEMAKAIAN-AI.md`; hasil release-gate: `docs/RELEASE_REPORT.md`;
  - diagram ditulis dengan Mermaid dan dipastikan bisa dirender;
  - sebelum commit, periksa daftar ini dan sebutkan di pesan akhir dokumen mana yang diperbarui.
- **graphify per fitur:**
  - jalankan `graphify update .` sekali saat sebuah fitur atau perbaikan selesai, sebelum commit-nya, tanpa menunggu
    diminta;
  - jangan dijalankan setelah setiap file diubah, dan tidak perlu untuk perubahan yang hanya menyentuh dokumen;
  - `graphify update` hanya mengekstrak ulang kode. Perubahan dokumen baru masuk graph lewat `/graphify --update`,
    yang memakai token, jadi jalankan hanya kalau pemilik meminta.

## Hal yang mudah menjebak

- **Database bersama:** server lokal (`npm run dev`) memakai database Neon yang sama dengan produksi. Data uji yang
  dibuat di browser harus dihapus lagi. Bila `npm run test:db` gagal di tengah jalan, periksa sisanya dengan
  `node --env-file=.env.local scripts/bersihkan-data-uji.mjs` lalu hapus dengan `--hapus`; tes baru wajib memakai pola id `<awalan>-${Date.now()}-<nama>`. Migrasi (`node --env-file=.env.local node_modules/drizzle-kit/bin.cjs
  migrate`) langsung berlaku di produksi, jadi migrasi harus bersifat menambah dan tidak merusak kode yang sedang
  berjalan.
- **Jatah Workers AI:**
  - binding `AI` di server lokal memanggil akun Cloudflare aplikasi, jadi jatah 10.000 neuron per hari dipakai bersama
    dengan produksi;
  - jangan memproses rekaman atau menjalankan AI tanpa perlu;
  - jatah habis ditandai galat 4006.
- **Dua akun Cloudflare:**
  - `SET_UJI_CF_ACCOUNT_ID` dan `SET_UJI_CF_API_TOKEN` (set uji, `npm run eval`) adalah akun lain, bukan akun
    aplikasi;
  - jangan beri nama `CLOUDFLARE_*` di `.env.local`, karena server pengembangan akan gagal menyala.
- **Paket gratis:** satu pemanggilan Worker hanya boleh membuat 50 permintaan keluar, dan Neon serta Deepgram ikut
  dihitung. Karena itu pemrosesan rekaman berantai, satu unit kecil per instance Workflow (`docs/PLAN.md`
  bagian 26).
- **Kamus bahasa Inggris:**
  - `src/lib/i18n/en.ts` diedit langsung; kuncinya adalah teks bahasa Indonesia persis seperti di kode;
  - tes `i18n.test.ts` di `npm run check` menunjukkan teks yang belum diterjemahkan;
  - pengumpul kunci hanya melihat `t("…")`, `jsonError`, `UserFacingError`, dan `ShareError` dengan teks literal.
- **Cron Trigger:** server lokal tidak bisa memicunya. Uji fungsinya lewat tes database.
- **Mikrofon:** di panel browser bawaan mikrofon diblokir. Uji perekam dengan aliran suara buatan (oscillator) atau
  di HP.

## Menyiapkan laptop atau akun baru

- **`.env.local`:** salin manual, jangan lewat git atau chat. Daftar variabelnya ada di `.env.example`.
- **`npm install`:** lalu `npm run dev`. Login Cloudflare (`npx wrangler login`) dibutuhkan untuk binding AI
  jarak jauh.
- **graphify:**
  - pasang CLI-nya: `pip install graphifyy`;
  - bangun graph lewat `/graphify .` sekali, karena `graphify-out/` tidak ikut di git.
- **Data pengguna:** proyek ini berisi rekaman orang sungguhan. Jangan menempelkan transkrip atau summary pengguna ke
  chat atau layanan luar.
