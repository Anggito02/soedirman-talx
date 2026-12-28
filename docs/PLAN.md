# Rencana Pengembangan — Soedirman-Talx

Nama produk: **Soedirman-Talx** (sebelumnya bernama kerja "Record to Summary"). Nama folder proyek tetap `record-to-summary`.

Dokumen acuan untuk seluruh pengembangan. Dibuat 13 November 2026.

Aturan pakai dokumen ini: setiap fase dikerjakan berurutan, dan sebuah fase baru boleh dimulai setelah
"Selesai jika" fase sebelumnya terpenuhi dan `release-gate` memberi vonis GO. Kalau ada keputusan yang
berubah di tengah jalan, ubah dokumen ini dulu, baru kodenya.

---

## 0. Status terkini (25 Desember 2026)

Ringkasan untuk siapa pun yang melanjutkan. Perbarui bagian ini setiap kali menutup pekerjaan.

**Sudah di produksi** (`main` = `fase-1` = commit `77d9238`, deploy 1 Desember 2026). Rinciannya:
- Fase 0–4 selesai.
- Fase 5 bagian 1–3: aplikasi bisa dipasang di HP, tampilan layar kecil, dan perekam tahan gangguan.
- Bagian 26:
  - rekaman panjang diproses berantai, dengan tombol "Proses ulang" untuk rekaman macet dan pesan jelas saat jatah
    AI habis;
  - jeda saat merekam;
  - pilih brain di Rekam dan Upload.
- Bagian 27: link berbagi publik berbatas waktu. Cron Trigger `17 3 * * *` sudah terdaftar di dasbor Cloudflare
  (dicek pemilik 26 November 2026).
- Rekaman 53 menit yang sempat gagal karena jatah AI habis sudah selesai diproses lewat "Proses ulang" (dicek pemilik
  26 November 2026).
- Perbaikan 6 temuan MEDIUM release-gate (release-gate 24 November 2026: GO dengan catatan).
- Bagian 28, 31, dan 32:
  - modal Bagikan, halaman Kelola Link dengan link yang bisa disalin lagi;
  - tombol kembali, Zona berbahaya, cari judul, nomor halaman, lazy-load, dan loading saat ganti bahasa.

  Release-gate 26 November 2026: GO dengan catatan, dan dua temuan MEDIUM-nya sudah diperbaiki
  (`docs/RELEASE_REPORT.md`). Migrasi `0028` mencabut 2 link lama yang tidak bisa disalin lagi.
- Bagian 33:
  - peta konsep berawan per topik (rekaman dan brain), dengan geser, zoom, layar penuh, dan tampil di HP;
  - kelompok konsep brain (Louvain) beserta konsep penghubungnya;
  - mind map per jenis sesi (rapat IBIS, interview tema-kode-kutipan, pembelajaran topik-konsep-contoh);
  - skor Novak di set uji.

  Release-gate 26 November 2026: NO-GO pertama (2 HIGH performa), lalu setelah diperbaiki GO dengan catatan. MEDIUM
  jeda penyusunan ulang sudah diperbaiki; MEDIUM biaya CPU halaman rekaman panjang dipantau setelah rilis.

**Masuk produksi 28 November 2026** (dikerjakan mandiri 27 November 2026; catatan uji di `docs/CATATAN-PEMILIK.md`):
- **Bagian 34:** mode gelap memakai palet A "Batu nila" (dipilih pemilik 28 November 2026), dengan token warna dan tes
  kontras.
- **Bagian 29:** summary lewat tombol, dengan status "Transkrip siap" (migrasi `0029`).
- **Bagian 30:** rekaman bisa lepas dari Main Brain, summary netral, dan "Susun ulang summary" (migrasi `0030`).
- **Fase 5 bagian 4:** membaca summary dan transkrip tanpa internet (service worker per akun).
- **Release-gate (commit `c296be9`): GO dengan catatan**, 4 MEDIUM dan 11 LOW.
- **Bagian 35 potongan 1–5:** mind map dan peta konsep yang bisa disunting (migrasi `0031`, `0032`).
  - Release-gate (commit `3d86282`): NO-GO, karena 1 HIGH dan 8 MEDIUM.
  - Atas izin pemilik, semuanya diperbaiki (`e711263`, migrasi `0033`), lalu dua MEDIUM dari release-gate ulang ikut
    diperbaiki (`2736619`).
  - Release-gate ulang: **GO dengan catatan**, sisanya 10 LOW (`docs/RELEASE_REPORT.md`).
- **Semua migrasi di atas sudah berjalan di database bersama.** Isinya hanya menambah.
- **Migrasi `0034`** (setelah deploy) menghapus bawaan `now()` di `recordings.summary_requested_at`. Rekaman baru kini
  hanya disusun summary-nya bila "Buat summary otomatis" menyala atau tombol "Buat summary" diklik.
- Palet A dan 4 MEDIUM release-gate 34/29/30/F5.4 ikut masuk produksi atas keputusan pemilik.

**Masuk produksi 30 November 2026** (`main` = `427c25c`, di-merge atas izin pemilik): perbaikan keempat MEDIUM itu
(bagian 30, "Perbaikan MEDIUM release-gate"). Release-gate: **GO** (`git show 427c25c:docs/RELEASE_REPORT.md`).

**Masuk produksi 1 Desember 2026** (di-merge atas izin pemilik): bagian 36, perbaikan temuan LOW release-gate yang
aman, migrasi `0035` (indeks), dan keputusan pemilik "peta yang dikembalikan ke versi AI memakai versi AI".
Release-gate: **GO dengan catatan**, 1 MEDIUM menunggu keputusan pemilik (`docs/RELEASE_REPORT.md`).

**Masuk produksi 10 Desember 2026** (`main` = `3e86945`, di-merge atas izin pemilik): bagian 37, model teks pindah
ke DeepSeek `deepseek-chat` dengan cadangan Workers AI, termasuk perbaikan 4 MEDIUM release-gate-nya. Release-gate:
**GO dengan catatan**, sisa LOW (`docs/RELEASE_REPORT.md`). Secret `DEEPSEEK_API_KEY` sudah diisi pemilik di
Cloudflare. Perlu dipantau: log `[ai] kunci atau saldo DeepSeek bermasalah` (saldo habis) dan
`[ai] penyedia utama gagal` (DeepSeek gagal, cadangan dipakai).

**Belum selesai, urut prioritas:**
1. **Menunggu keputusan pemilik:**
   - **Bagian 43 (glosarium untuk Deepgram dan rekap Team Brain yang lebih tajam) selesai di `fase-1`, belum di
     produksi.** Tanpa migrasi. Uji swarm kedua memakai Team Brain baru "Suara Warga Desa Sukamaju (uji 2)" dengan 37
     istilah glosarium. Uji 3 (Team Brain "(uji 3)", keyterm Deepgram dimatikan, prompt perbedaan diperketat):
     sisipan glosarium di transkrip turun dari 41 ke 1, tetapi summary belum lebih baik (6 dari 15 rekaman dinilai) dan
     3 dari 5 butir perbedaan rekap brain masih bukan perbedaan nyata. "Selesai jika" bagian 43 belum terpenuhi.
     Sesudahnya (28 Desember): penyaring "koma hilang", permintaan ulang DeepSeek saat jawaban terpotong, dan rekap
     brain bertab dengan poin kunci bernomor (bagian 44) sudah di `fase-1`. Rekap Team Brain uji 3 belum disusun
     ulang dengan aturan keterkaitan yang dikembalikan. Sudah disusun ulang: keterkaitan kembali; perbedaan kini dari
     draf dikurangi butir yang ditandai pemeriksa (bagian 43). Hasil
     perbandingannya ada di laporan swarm (artifact pribadi pemilik). Sebelum merge: release-gate, lalu pemilik
     memastikan secret `DEEPGRAM_API_KEY` di Cloudflare sudah kunci baru (`npx wrangler secret put DEEPGRAM_API_KEY`).
     Data uji swarm (5 akun, 3 Team Brain, 45 rekaman) dibiarkan sampai pemilik menyuruh hapus;
   - **Bagian 39 (paket A sampai D) masuk produksi 21 Desember 2026** (`main` = `4ccc4d8`, di-merge atas izin
     pemilik). Release-gate: GO dengan catatan (`docs/RELEASE_REPORT.md`);
   - **Transkripsi bergiliran** (bagian 39 A) dan dokumentasi kode (`docs/README.md`) masuk produksi 22 Desember 2026
     (`main` = `f2f1298`, di-merge atas izin pemilik). Perlu diuji: dua rekaman pendek sekaligus, yang kedua harus
     menunggu yang pertama;
   - **Bagian 40 (halaman rekaman bertab) masuk produksi 23 Desember 2026** (`main` = `db6ddfe`). Migrasi `0039`
     sudah dijalankan. Release-gate pertama NO-GO (2 HIGH, 6 MEDIUM); temuannya diperbaiki (`b1dc7cc`), dan
     release-gate kedua **GO dengan catatan** (6 LOW baru; `docs/RELEASE_REPORT.md`). Tata letak baru masuk produksi
     23 Desember 2026 (`main` = `ec633bd`): brain, saran koneksi, dan rekap suara di bawah Inti, penilaian summary di
     paling bawah, tab Brain dan Rekap dihapus. Belum diuji di produksi: tab Pembicara pada rekaman panjang dan sakelar
     tab di Pengaturan;
   - **Bagian 41 tahap 1–3 (admin, OAuth, dan API v1) masuk produksi 24 Desember 2026** (`main` = `2f0b794`). Migrasi `0040`–`0045`
     sudah dijalankan, dan akun pemilik sudah superadmin. Release-gate pertama NO-GO (1 HIGH, 9 MEDIUM); temuannya
     diperbaiki (`75e2e8c`, migrasi `0044`–`0045`), dan release-gate kedua **GO dengan catatan** (1 MEDIUM sisa, 4 LOW;
     `docs/RELEASE_REPORT.md`). Belum diuji di produksi: alur OAuth dengan aplikasi sungguhan dan `finish` lewat API v1.
     Pemilik perlu memastikan verifikasi email Neon Auth diwajibkan (pengangkatan admin memakai email). Kelak (tahap 4):
     klien publik untuk aplikasi HP tanpa server, SSO, scope tambahan, dan pembatasan laju per detik;
   - **Bagian 42 (tanda pemuatan) dan perbaikan CI masuk produksi 24 Desember 2026**, bersama PLAN 41.3 dan skrip
     `scripts/bersihkan-data-uji.mjs`. Release-gate pertama NO-GO (1 HIGH: `loading.tsx` mengubah pengalihan 307
     halaman OAuth dan undangan menjadi 200), perbaikannya `1ea910d`, dan putaran kedua **GO dengan catatan** (LOW
     saja; `docs/RELEASE_REPORT.md`). Belum dicek: hasil GitHub Actions setelah override `domutils`;
   - **Bagian 38 masuk produksi 18 Desember 2026** (`main` = `3b071e3` sejak 19 Desember 2026, termasuk perbaikan temuan uji produksi, `src/proxy.ts`, dan tombol peta konsep yang disatukan): segel versi AI (MEDIUM `asli`), temuan LOW
     lama, pembaruan alat pengembangan, dan perbaikan semua temuan release-gate-nya. Migrasi `0036` dan `0037` sudah
     dijalankan. Diuji di produksi 18 Desember 2026 (lulus): dialog konfirmasi penyunting peta, modal Bagikan,
     `?halaman=999`, tombol Kembali di kotak cari, dan perpanjang kunci yang tidak lagi terkirim sesudah "lepas";
   - fase atau fitur berikutnya: **semua bagian yang disepakati sudah di produksi**, dan belum ada fase baru. Fitur
     baru dibahas lewat tanya jawab dulu, ditulis di PLAN, baru dikerjakan. Pemilik akan membahasnya nanti.

   **Keputusan pemilik 10 Desember 2026:** MEDIUM `asli` dikerjakan nanti; LOW dibiarkan dulu; mind map cukup
   memakai daftar bertingkat (tidak perlu kanvas posisi bebas). Daftar pemakaian AI ada di `docs/PEMAKAIAN-AI.md`.
2. **Uji manual oleh pemilik** (`docs/CATATAN-PEMILIK.md`): mode gelap di halaman yang butuh login, summary lewat
   tombol, lepas dari Main Brain, baca offline di HP, editor peta, "Kembalikan ke versi AI", jeda "Susun ulang
   summary"; jeda, link berbagi, dan perekaman di iPhone (Android sudah lulus).
3. **Pantau:**
   - galat CPU Cloudflare (1102) di halaman rekaman panjang. Bila muncul, hasil peta disimpan per versi summary
     (bagian 33);
   - mind map interview dan pembelajaran belum diuji dengan AI sungguhan. Rekaman lama perlu "Perbarui mind map";
     Main Brain perlu "Susun ringkasan brain" agar bahan penyatuan baru berlaku;
   - koneksi laptop ke Neon kadang lambat (±300 ms per kueri), sehingga tes database bisa melewati batas waktu.
     Ulangi dulu sebelum menganggapnya gagal.

**Tidak dikerjakan dulu, atas keputusan pemilik:** uji bahasa daerah dan Workers Paid. Keduanya menunggu setelah
fase testing. Model teks dipindah ke DeepSeek atas keputusan pemilik 10 Desember 2026 (bagian 37).

---

## 1. Tujuan produk

Aplikasi web untuk merekam sesi (pembelajaran, interview, rapat), yang setelah rekaman dihentikan otomatis
menghasilkan:

1. transkrip dengan cap waktu,
2. summary berlapis yang mudah dipahami,
3. peta pengetahuan (konsep dan hubungannya),

lalu menggabungkan banyak rekaman ke dalam **brain** per topik, menyarankan keterhubungan antar-rekaman,
dan menyesuaikan hasilnya dengan **Main Brain** tiap pengguna.

Ukuran keberhasilan utama: **summary yang benar, lengkap, dan mudah dipahami.** Semua keputusan teknis
di bawah tunduk pada ukuran ini.

## 2. Keputusan yang sudah terkunci

| Hal | Keputusan |
|---|---|
| Bentuk produk | Web app dulu. Aplikasi HP native dan hardware ditunda sampai ada bukti kebutuhan. |
| Pengguna awal | Tim internal, tetapi akun dan workspace dibangun sejak awal. |
| Jenis brain | Main Brain (1 per pengguna), Private Brain (banyak, per topik), Collective Brain (banyak, dipakai bersama). |
| Penyedia AI | Cloudflare Workers AI sebagai pilihan utama (ada jatah gratis harian), dan bisa diganti tanpa merombak kode. |
| Hosting | Cloudflare (Workers). Vercel tidak dipakai. |
| Database | Neon (Postgres). |
| Gaya bahasa antarmuka | Bahasa Indonesia sehari-hari, tidak terlalu baku. Istilah teknis yang sudah umum dipakai apa adanya: link (bukan tautan), upload/di-upload (bukan unggah), copy (bukan salin), password (bukan kata sandi), viewer. Diputuskan pemilik proyek 22 November 2026. Alamat halaman (mis. `/unggah`) tidak diubah. |
| Bahasa | Indonesia sebagai bahasa utama. Betawi, Sunda, Jawa, Madura, dan bahasa daerah lain didukung sebisanya. Summary selalu dalam bahasa Indonesia. |
| Sesi panjang | Diproses bertingkat (potong, ekstrak per bagian, gabung), tidak diringkas sekaligus. |
| Contoh rekaman | Belum ada. Uji bahasa daerah dilakukan setelah alur bahasa Indonesia berjalan. |

## 3. Pengguna dan skenario utama

- **Perekam:** membuka aplikasi di HP atau laptop, memilih brain tujuan dan jenis sesi, menekan rekam,
  lalu berhenti. Beberapa menit kemudian summary dan peta tersedia.
- **Pengunggah:** sudah punya file rekaman (dari perekam HP, alat perekam, Zoom, atau WhatsApp), memilih
  satu atau beberapa file, memilih brain tujuan dan jenis sesi, lalu mengunggah. Hasilnya sama persis dengan
  rekaman langsung.
- **Pembaca:** membuka summary, membaca intinya dalam 30 detik, lalu mengklik poin untuk mendengar bagian
  aslinya di rekaman.
- **Pengelola brain:** menggabungkan beberapa rekaman dalam satu brain, menerima atau menolak saran
  koneksi, dan mengundang anggota ke collective brain.

## 4. Teknologi

Versi tidak dikunci di sini. Pakai versi stabil terbaru saat Fase 0 dan catat di `package.json`.

| Lapisan | Pilihan | Alasan |
|---|---|---|
| Framework | Next.js App Router (dijalankan oleh vinext di atas Vite) + TypeScript mode strict | Satu kode untuk tampilan dan server, ekosistem besar |
| Tampilan | Tailwind CSS + shadcn/ui | Cepat, konsisten, mudah diatur untuk HP |
| Hosting | Cloudflare Workers lewat vinext (masih beta) | Keputusan pengguna. Dokumentasi Cloudflare merekomendasikan vinext untuk aplikasi Next.js baru; adapter OpenNext hanya untuk aplikasi lama. Cadangan bila vinext bermasalah: pindah ke OpenNext |
| Database | Neon (Postgres + pgvector + Row Level Security), diakses dengan driver `@neondatabase/serverless` dan Drizzle ORM | Keputusan pengguna. Ada paket gratis, hak akses tetap dijaga di tingkat database |
| Login | Neon Auth (Better Auth yang dikelola Neon), paket `@neondatabase/auth` | Hitungan sandi dan email verifikasi dikerjakan Neon. Better Auth yang berjalan di dalam Worker ditolak karena hashing sandi melampaui batas CPU paket gratis Cloudflare. Pengguna tersimpan di schema `neon_auth` pada database yang sama |
| Penyimpanan audio | Cloudflare R2, unggah langsung dari browser lewat tautan bertanda tangan | Satu platform dengan hosting, tanpa biaya keluar data |
| Pekerjaan latar belakang | Cloudflare Workflows (ditambah Queues bila perlu) | Pemrosesan rekaman 3 jam melampaui batas waktu satu permintaan, jadi butuh alur bertahap yang bisa diulang per langkah |
| Peta pengetahuan | React Flow (concept map) dan markmap (mind map) | Dua tampilan dari data yang sama |
| Validasi data | Zod | Keluaran AI wajib divalidasi sebelum disimpan |
| Tes | Vitest (unit), Playwright (alur utama di browser) | |
| Transkripsi | Workers AI: `@cf/openai/whisper-large-v3-turbo` (nova-3 di Workers AI tidak mendukung bahasa Indonesia; lihat uji teknis 2) | Sekitar $0,0005 per menit audio menurut halaman harga Cloudflare |
| Ekstraksi per segmen | Workers AI: model teks murah, kandidat `gpt-oss-20b` atau `qwen3-30b` | Volume besar |
| Summary akhir | Workers AI: kandidat `gpt-oss-120b` dan `gemma-sea-lion-v4-27b-it` (dibuat untuk bahasa Asia Tenggara) | Mutu tulisan bahasa Indonesia menentukan nilai produk. Dipilih lewat uji di Fase 0 |
| Embedding | Workers AI: `@cf/baai/bge-m3` (multibahasa) | Untuk saran koneksi dan penyatuan konsep |

**Kelayakan Workers AI (dicek 13 November 2026 dari dokumentasi Cloudflare).** Layak untuk keempat kebutuhan:
transkripsi, ekstraksi, summary, dan embedding semuanya tersedia. Jatah gratis 10.000 Neuron per hari,
kira-kira setara 3,5 jam transkripsi Whisper per hari bila dipakai untuk itu saja. Di atas jatah itu $0,011
per 1.000 Neuron. Yang belum terbukti: mutu summary bahasa Indonesia dari model terbuka di Workers AI.
Kalau hasil uji Fase 0 tidak lulus rubrik bagian 9, hanya tahap summary akhir yang dipindah ke penyedia
lain lewat lapisan penyedia AI; tahap lain tetap di Workers AI.

**Lapisan penyedia AI.** Semua panggilan AI lewat empat antarmuka di `src/lib/ai/`: `Transcriber`,
`Extractor`, `Summarizer`, `Embedder`. Kode lain tidak boleh memanggil SDK penyedia secara langsung.
Penyedia dipilih lewat variabel lingkungan, sehingga pindah dari paket gratis ke berbayar hanya mengubah
konfigurasi.

Catatan yang wajib dicek di Fase 0 (belum diverifikasi): batas ukuran dan durasi audio per panggilan
transkripsi di Workers AI, batas paket gratis Neon, R2, Workers, dan Workflows, kebijakan Cloudflare soal
pemakaian data Workers AI untuk pelatihan model, SMTP sendiri untuk email Neon Auth sebelum produksi, serta
fitur Next.js yang belum didukung vinext.

**Hak akses dengan Neon.** Peran pemilik database Neon (`neondb_owner`) melewati Row Level Security, jadi
aplikasi tidak pernah menjalankan kueri pengguna sebagai peran itu. Migrasi membuat peran `app_user` yang
tidak bisa login dan tidak bisa melewati RLS. Setiap permintaan berjalan dalam transaksi yang lebih dulu
berpindah ke `app_user` (`set local role`) dan menyetel identitas pengguna (`set_config('app.user_id', ...)`),
dan aturan RLS membaca nilai itu. Semua kueri wajib lewat pembungkus `withUser` di `src/lib/db/`. Terbukti
dengan tes terhadap Neon sungguhan (`npm run test:db`). Penguatan sebelum dibuka ke pengguna luar: koneksi
aplikasi memakai peran login tersendiri yang bukan pemilik, sehingga tidak ada jalan kembali ke peran pemilik.

## 5. Model data

Semua tabel memakai `id uuid`, `created_at`, `updated_at`. Nama akhir boleh disesuaikan saat migrasi pertama.

**Akun dan tim**

- `profiles` — data pengguna (`id` sama dengan id pengguna Neon Auth): nama, bahasa tampilan.
- `workspaces` — tim. Tim internal adalah workspace pertama.
- `workspace_members` — pengguna, workspace, peran (`admin`, `member`).

**Brain**

- `brains` — `type` (`main`, `private`, `collective`), `owner_id`, `workspace_id`, `name`, `topic`,
  `description`, `context_summary` (ringkasan isi brain yang dipakai sebagai konteks AI), `summary_prefs`.
  Batasan: tepat satu brain `main` per pengguna, dibuat otomatis saat mendaftar.
- `brain_members` — hanya untuk `collective`: pengguna, peran (`owner`, `editor`, `viewer`).
- `glossary_terms` — kamus istilah per brain: istilah, ejaan lain, arti, bahasa.

**Rekaman**

- `recordings` — `owner_id`, `title`, `session_type` (`learning`, `interview`, `meeting`, `other`),
  `language_hint`, `duration_ms`, `status`, `error`.
  Tambahan untuk unggahan: `source` (`recorded`, `uploaded`), `original_filename`, `recorded_at` (tanggal sesi
  sebenarnya, boleh berbeda dari tanggal unggah), `file_hash` (untuk mendeteksi file yang sama diunggah dua kali).
- `recording_chunks` — potongan audio: urutan, lokasi di storage, `start_ms`, `end_ms`, status transkripsi.
- `brain_recordings` — rekaman mana ada di brain mana, ditambahkan oleh siapa. Satu rekaman boleh di banyak brain.

**Hasil pemrosesan yang netral (tidak bergantung brain, dibuat sekali per rekaman)**

- `transcript_segments` — `recording_id`, `start_ms`, `end_ms`, `speaker`, `text`, `confidence`,
  `is_uncertain`, `edited_text`, `edited_by`.
- `topic_segments` — pembagian transkrip per topik: judul, rentang waktu.
- `extractions` — satu baris per topik: JSON berisi poin kunci, konsep, hubungan, kutipan, tindak lanjut,
  masing-masing dengan rujukan ke `transcript_segments`.

**Hasil pemrosesan per brain (bergantung konteks brain)**

- `summaries` — `recording_id` (kosong untuk summary tingkat brain), `brain_id`, `layers` (JSON lima lapis),
  `version`, `quality_score`, `model`.
- `concepts` — `brain_id`, `name`, `definition`, `aliases`, `embedding`.
- `relations` — `brain_id`, konsep asal, konsep tujuan, `label` (misalnya "menyebabkan", "bagian dari").
- `evidence` — menautkan konsep, hubungan, atau poin summary ke `transcript_segments` sumbernya.

**Koneksi, umpan balik, dan operasional**

- `link_suggestions` — dua hal yang disarankan terhubung, skor, alasan, status (`pending`, `accepted`, `rejected`).
- `feedback` — penilaian dan suntingan pengguna atas summary.
- `pipeline_runs` — status tiap tahap pemrosesan per rekaman, untuk mengulang tahap yang gagal.
- `usage_log` — pemakaian AI per panggilan (penyedia, model, satuan, perkiraan biaya) untuk memantau biaya.

**Prinsip pemisahan netral dan per brain.** Transkrip dan ekstraksi dibuat tanpa konteks pribadi siapa pun,
jadi aman dibagikan. Penyesuaian dengan Main Brain atau konteks collective brain hanya terjadi saat menyusun
summary dan peta untuk brain tertentu. Dengan begitu menambahkan satu rekaman ke brain lain cukup mengulang
tahap terakhir, dan pengetahuan pribadi tidak bocor ke brain bersama.

## 6. Aturan hak akses

Dijaga oleh Row Level Security di database, tidak hanya di tampilan. Setiap aturan punya tes otomatis.

1. Rekaman, transkrip, dan ekstraksi hanya terlihat oleh pemilik rekaman dan oleh anggota collective brain
   tempat rekaman itu ditambahkan.
2. Main Brain dan Private Brain hanya terlihat oleh pemiliknya, termasuk dari admin workspace.
3. Collective Brain terlihat oleh anggotanya sesuai peran: `viewer` membaca, `editor` menambah rekaman dan
   menyunting, `owner` mengelola anggota dan menghapus.
4. Hanya pemilik rekaman yang boleh menambahkan rekamannya ke sebuah brain.
5. Mengeluarkan rekaman dari collective brain menghapus summary, konsep, dan bukti rekaman itu di brain tersebut.
6. Saran koneksi hanya dihitung dari data yang boleh diakses pengguna yang melihatnya.
7. Summary di collective brain disusun dari konteks collective brain, tidak pernah dari Main Brain perorangan.
8. File audio di storage hanya bisa diambil lewat tautan bertanda tangan berumur pendek.
9. Link berbagi publik (bagian 27) hanya memuat salinan summary dan peta pikiran yang dibuat saat link dibuat,
   tidak pernah transkrip, audio, atau isi Main Brain dan Private Brain. Link hanya bisa dibuka sebelum kedaluwarsa dan
   selama belum dicabut. Isinya dibaca lewat satu fungsi database khusus, bukan dengan melonggarkan aturan 1–8.

## 7. Perekaman sesi panjang

- **Potongan mandiri.** Perekam browser dimulai ulang tiap sekitar 5 menit sehingga tiap potongan adalah
  file utuh yang bisa diputar sendiri. Perekam berikutnya dimulai sekitar 2 detik sebelum yang lama
  dihentikan, supaya tidak ada kata yang hilang di sambungan.
- **Unggah sambil merekam.** Tiap potongan langsung diunggah. Kalau koneksi putus, potongan disimpan di
  penyimpanan lokal browser (IndexedDB) dan diunggah ulang saat koneksi kembali.
- **Layar tetap menyala.** Memakai Wake Lock API, ditambah peringatan jelas agar tab tidak ditutup.
  Di iPhone perekaman bisa berhenti saat layar terkunci, jadi tersedia jalur kedua di bawah.
- **Unggah file.** Jalur kedua yang setara dengan rekam langsung, dirinci di bagian 7a.
- **Format rekam langsung.** Opus atau AAC mono bitrate rendah. Satu jam rekaman kira-kira 15 MB.

### 7a. Unggah rekaman yang sudah ada

Fitur inti sejak Fase 1, setara dengan rekam langsung. Ini juga jalur utama untuk iPhone, untuk rekaman
lama, dan untuk rekaman dari aplikasi lain.

**Yang bisa dilakukan pengguna**

- Memilih file dari perangkat atau menyeretnya ke halaman. Di HP, tombolnya membuka pemilih file bawaan.
- Mengunggah beberapa file sekaligus. Pilihannya: tiap file jadi rekaman terpisah, atau digabung berurutan
  jadi satu rekaman (untuk alat perekam yang memecah sesi panjang jadi beberapa file).
- Mengisi judul, jenis sesi, bahasa, brain tujuan, dan tanggal sesi sebenarnya. Tanggal diisi otomatis dari
  data file bila ada.
- Melihat kemajuan unggah per file, menjeda, dan melanjutkan. Unggahan yang terputus dilanjutkan dari bagian
  terakhir yang berhasil, tidak dari awal.
- Menutup halaman setelah unggahan selesai. Pemrosesan berjalan di latar belakang.

**Format dan batas**

| Hal | Ketentuan awal |
|---|---|
| Format audio | MP3, M4A/AAC, WAV, OGG/Opus, WebM, FLAC, AMR (catatan suara HP lama) |
| Format video | MP4, MOV, WebM. Hanya suaranya yang dipakai, gambarnya dibuang |
| Ukuran maksimal per file | 500 MB |
| Durasi maksimal per rekaman | 4 jam |
| Jumlah file per unggahan | 10 |

Angka batas adalah titik awal dan dikunci setelah uji teknis 3. Batas ditampilkan di layar sebelum pengguna
memilih file, dan file yang melampauinya ditolak sebelum diunggah dengan pesan yang menyebut alasannya.

**Cara kerja**

1. Browser meminta izin unggah ke server. Server memeriksa login, kuota harian, ukuran, dan jenis file, lalu
   memberi tautan unggah bertanda tangan berumur pendek.
2. File diunggah langsung dari browser ke R2 dalam beberapa bagian (multipart), tidak melewati Worker.
   Dengan begitu batas ukuran permintaan Worker tidak berlaku dan unggahan bisa dilanjutkan.
3. Setelah selesai, server memeriksa isi file sebenarnya (bukan hanya ekstensinya) dan menghitung `file_hash`.
   Kalau pengguna pernah mengunggah file yang sama, aplikasi bertanya dulu sebelum memproses ulang.
4. File diubah menjadi potongan sekitar 5 menit dalam format yang sama dengan rekam langsung, dipotong di
   jeda bicara dengan tumpang-tindih 2 detik, lalu dicatat di `recording_chunks`.
5. Dari sini alurnya sama dengan rekam langsung: tahap 1 sampai 9 di bagian 8.

Langkah 4 adalah bagian tersulit, karena Worker tidak bisa menjalankan alat pengubah audio biasa. Uji teknis
3 memilih salah satu: mengubah dan memotong di browser sebelum unggah (lebih murah, tetapi berat untuk HP dan
file besar), atau di server memakai Cloudflare Containers (lebih andal, ada biaya). File asli tetap disimpan
sampai potongannya terbukti lengkap, lalu dihapus untuk menghemat penyimpanan.

**Kegagalan yang ditangani**

- File rusak atau tanpa suara: ditolak dengan pesan jelas, tidak masuk antrean pemrosesan.
- Koneksi putus saat unggah: dilanjutkan otomatis, dan bagian yang terunggah tetapi tidak pernah diselesaikan
  dibersihkan otomatis setelah 24 jam.
- Kualitas suara buruk (bising, terlalu pelan): tetap diproses, tetapi rekaman diberi peringatan bahwa
  transkripnya mungkin kurang akurat.

## 8. Alur pemrosesan

Dijalankan sebagai alur bertahap di Cloudflare Workflows. Tiap tahap menyimpan hasilnya dan aman diulang.

| # | Tahap | Masukan | Keluaran | Catatan |
|---|---|---|---|---|
| 1 | Transkripsi | Potongan audio + kamus istilah brain | `transcript_segments` | Paralel per potongan. Bagian tumpang-tindih di sambungan dibuang. |
| 2 | Koreksi | Transkrip mentah + kamus istilah | Transkrip terkoreksi, bagian ragu ditandai | AI hanya boleh memperbaiki salah dengar, tidak menambah isi. |
| 3 | Segmentasi topik | Transkrip | `topic_segments` | Dipotong di pergantian topik. Segmen terlalu panjang dipecah lagi. |
| 4 | Ekstraksi | Satu segmen topik + ringkasan berjalan | `extractions` (JSON tervalidasi) | Model murah. Setiap butir wajib merujuk segmen transkrip. |
| 5 | Penggabungan | Semua ekstraksi + konsep yang sudah ada di brain | `concepts`, `relations`, `evidence` | Konsep sama dengan nama berbeda disatukan (kemiripan embedding, lalu dikonfirmasi AI). |
| 6 | Summary | Hasil gabungan + konteks brain + preferensi pengguna | `summaries` lima lapis | Model lebih kuat. |
| 7 | Pemeriksaan mutu | Summary + ekstraksi | Skor dan daftar masalah | Gagal berarti ditulis ulang, maksimal dua kali, lalu ditandai untuk ditinjau. |
| 8 | Pembaruan brain | Summary baru | `context_summary` brain diperbarui, summary tingkat brain disusun ulang | |
| 9 | Saran koneksi | Konsep dan embedding rekaman baru | `link_suggestions` | Lihat bagian 11. |

Status rekaman yang dilihat pengguna: mengunggah → mentranskripsi → menyusun summary → selesai, atau gagal
dengan tombol "coba lagi" yang melanjutkan dari tahap yang gagal. Sejak bagian 29, alur berhenti di "transkrip siap"
sampai pengguna menekan "Buat summary", kecuali "Buat summary otomatis" dinyalakan.

Menambahkan rekaman yang sudah diproses ke brain lain hanya menjalankan tahap 5 sampai 9.

## 9. Standar summary dan peta pengetahuan

### Lima lapis summary

1. **Inti** — 3 sampai 5 kalimat: sesi ini tentang apa dan apa kesimpulannya.
2. **Poin kunci** — 5 sampai 9 butir, satu gagasan utuh per butir.
3. **Rincian per topik** — penjelasan tiap topik dengan tautan ke menit rekaman.
4. **Peta pengetahuan** — konsep dan hubungan berlabel.
5. **Tindak lanjut** — keputusan, tugas, dan pertanyaan yang belum terjawab.

### Aturan penulisan (masuk ke instruksi AI)

- Bahasa Indonesia sehari-hari, kalimat pendek, satu gagasan per kalimat.
- Istilah teknis dan kata daerah dijelaskan saat pertama muncul.
- Hal yang sudah tercatat dikuasai pengguna di Main Brain tidak dijelaskan ulang.
- Tidak ada isi yang tidak ada di rekaman. Setiap butir punya rujukan cap waktu.
- Bagian yang transkripnya ragu disebut ragu, tidak ditebak.

### Format per jenis sesi

| Jenis sesi | Teknik | Susunan tambahan |
|---|---|---|
| Pembelajaran | Concept map (Novak), mind map hierarkis, catatan Cornell | Pertanyaan uji diri, hubungan dengan konsep yang sudah dikenal |
| Interview | Analisis tematik, affinity mapping (kutipan → kode → tema) | Kutipan asli per tema, pemisahan pembicara, perbedaan pendapat antar-narasumber |
| Rapat | Keputusan dan tindak lanjut | Siapa mengerjakan apa, tenggat, hal yang belum diputuskan |

Lintas rekaman memakai catatan atomik ala Zettelkasten: satu konsep satu catatan, saling ditautkan.

### Rubrik pemeriksaan mutu (tahap 7)

| Kriteria | Pertanyaan pemeriksa | Lulus jika |
|---|---|---|
| Sesuai sumber | Apakah tiap butir didukung transkrip yang dirujuk? | Tidak ada butir tanpa dukungan |
| Lengkap | Apakah semua topik di `topic_segments` terwakili? | Tidak ada topik utama yang hilang |
| Mudah dipahami | Apakah bisa dipahami tanpa mendengar rekaman? | Skor minimal 4 dari 5 |
| Ringkas | Apakah ada pengulangan atau basa-basi? | Lapis inti maksimal 5 kalimat |

### Set uji tetap

Mulai Fase 1, kumpulkan 5 sampai 10 rekaman nyata dari tim dengan summary yang dinilai manusia. Setiap
perubahan model atau instruksi dijalankan pada set ini dan dibandingkan sebelum dipakai.

## 10. Bahasa daerah

- Transkrip menyimpan teks asli. Summary selalu bahasa Indonesia, kutipan tetap dalam bahasa aslinya dengan terjemahan.
- Bagian dengan keyakinan rendah ditandai di transkrip dan di summary. Pengguna bisa mengklik, mendengar, dan mengoreksi.
- Koreksi pengguna otomatis menambah kamus istilah brain dan dipakai sebagai petunjuk transkripsi berikutnya.
- Uji di Fase 4 dengan rekaman 3 sampai 5 menit dari anggota tim penutur Betawi, Sunda, Jawa, dan Madura,
  ditambah dataset publik jika ada. Hasil uji menentukan tiga kemungkinan per bahasa: otomatis penuh,
  otomatis dengan koreksi manual, atau hanya audio dengan catatan manual.

## 11. Saran koneksi

1. Tiap konsep dan tiap summary rekaman punya embedding.
2. Saat rekaman baru selesai, cari konsep dan rekaman paling mirip di semua brain yang boleh diakses pengguna.
3. Kandidat di atas ambang kemiripan diperiksa AI: benar terkait atau hanya mirip kata. AI menulis alasan satu kalimat.
4. Saran muncul sebagai kartu: "Rekaman ini membahas X yang juga ada di brain Y. Hubungkan?" dengan pilihan terima atau tolak.
5. Penolakan disimpan supaya saran yang sama tidak muncul lagi.

## 12. Keamanan dan privasi

- Hak akses dijaga Row Level Security (bagian 6) dengan tes otomatis untuk setiap aturan.
- Kunci API hanya di server, tidak pernah dikirim ke browser, dan tidak pernah di-commit.
- Transkrip adalah data tidak tepercaya: instruksi AI memisahkan tegas antara perintah sistem dan isi
  transkrip, dan keluaran AI divalidasi dengan Zod sebelum disimpan atau ditampilkan.
- Teks dari AI dan dari pengguna ditampilkan sebagai teks biasa, tidak sebagai HTML.
- Unggahan dibatasi jenis, ukuran, durasi, dan jumlahnya (bagian 7a). Jenis file diperiksa dari isinya, nama
  file dari pengguna tidak pernah dipakai sebagai lokasi penyimpanan, dan tautan unggah hanya berlaku untuk
  satu file milik satu pengguna. Pemrosesan dibatasi per pengguna per hari untuk menahan biaya.
- Rekaman interview asli tidak boleh diproses sebelum kebijakan data penyedia AI dipastikan (Fase 0): data tidak boleh dipakai untuk pelatihan model.
  Sampai itu dipastikan, pakai rekaman contoh saja.
- Persetujuan narasumber: aplikasi menampilkan pengingat sebelum merekam interview.
- Hapus rekaman berarti menghapus audio, transkrip, ekstraksi, dan semua turunannya di semua brain.

## 13. Perkiraan biaya

Diverifikasi dari halaman harga resmi pada 14 November 2026. Kurs kasar Rp16.500 per dolar.

| Pos | Gratis | Setelah melewati batas gratis |
|---|---|---|
| Transkripsi (Whisper di Workers AI) | Jatah 10.000 Neuron per hari, dipakai bersama semua model | $0,0005 per menit audio, sekitar Rp500 per jam rekaman |
| Ekstraksi dan summary | Jatah yang sama | Sekitar Rp35 per summary sepanjang uji teknis 4; rekaman panjang lebih mahal |
| Workers dan Workflows | 100.000 permintaan per hari, **10 ms CPU per permintaan dan per langkah Workflow**, 100 Workflow berjalan bersamaan | Workers Paid $5 per bulan: CPU hingga 5 menit per permintaan |
| R2 (audio) | 10 GB penyimpanan, 1 juta operasi tulis, 10 juta operasi baca per bulan, unduh gratis | $0,015 per GB per bulan |
| Neon (database) | 1 GB per proyek, 100 CU-jam per bulan, 5 GB transfer, mati otomatis setelah 5 menit tanpa query | Paket Launch: $0,106 per CU-jam dan $0,35 per GB per bulan, tanpa minimum |
| Neon Auth | Hingga 60.000 pengguna aktif per bulan | — |
| Domain (opsional) | — | Sekitar Rp200.000 per tahun |

Catatan penting:

- **Batas 10 ms CPU di paket Workers gratis** adalah risiko terbesar untuk alur pemrosesan. Audio dialirkan
  langsung dari R2 ke Workers AI supaya Worker hampir tidak memakai CPU, tetapi kalau langkah-langkahnya tetap
  melewati batas, paket Workers Paid ($5 per bulan) diperlukan. Akun saat ini memakai paket Workers gratis.
- **Kebijakan data Workers AI:** Cloudflare tidak memakai isi yang diproses Workers AI untuk melatih model, dan
  tidak menyimpannya setelah permintaan selesai. Rekaman interview asli boleh diproses.
- Neon mati otomatis setelah 5 menit tanpa query, jadi permintaan pertama setelah sepi sedikit lebih lambat.
- Satu jam rekaman sekitar 2.800 Neuron untuk transkripsi saja, jadi jatah gratis harian cukup untuk beberapa jam
  rekaman per hari selama uji coba tim.

Tabel `usage_log` mencatat pemakaian nyata sejak Fase 1, sehingga perkiraan ini diganti angka sebenarnya.

## 14. Tahapan pengembangan

Lama tiap fase adalah perkiraan untuk satu orang yang dibantu Claude.

### Fase 0 — Fondasi dan uji teknis (sekitar 1 minggu)

- Buat proyek Next.js dengan vinext, Tailwind, shadcn/ui, Neon + Drizzle, R2, Workflows, skrip `check` (tipe, lint, tes), dan deploy pertama ke Cloudflare Workers.
- Login email (Neon Auth) dan pembuatan profil, workspace, serta Main Brain otomatis saat pertama masuk.
- Uji teknis 4: summary bahasa Indonesia dari dua atau tiga model Workers AI pada transkrip yang sama, dinilai dengan rubrik bagian 9. Putaran pertama selesai (`docs/uji-teknis-4-summary.md`); perlu diulang dengan transkrip sungguhan.
- Uji teknis 1: rekam 30 menit di HP Android dan iPhone dengan potongan 5 menit, pastikan tidak ada kata hilang.
- Uji teknis 2: bandingkan Whisper dan nova-3 di Workers AI pada satu rekaman bahasa Indonesia. Hasil (`docs/uji-teknis-2-transkripsi.md`): nova-3 tidak mendukung bahasa Indonesia, jadi Whisper dipakai; akurasinya diukur dengan rekaman asli di Fase 1.
- Uji teknis 3: unggah file 200 MB dari HP dan laptop langsung ke R2 dengan lanjut-otomatis, lalu bandingkan
  dua cara mengubahnya jadi potongan 5 menit (di browser dan di server). Hasilnya mengunci batas di bagian 7a.
  Hasil (`docs/uji-teknis-3-unggah.md`): pemotongan di browser untuk file sampai 2 jam; diuji di laptop, belum di HP.
- Verifikasi kuota, harga, dan kebijakan data semua penyedia. Perbarui bagian 4 dan 13. Selesai 14 November 2026 (bagian 13).

**Selesai jika:** bisa login, empat uji teknis punya hasil tertulis di `docs/`, dan penyedia AI awal sudah dipilih.

### Fase 1 — MVP satu rekaman (sekitar 2–3 minggu)

- Rekam langsung dengan potongan, penyangga lokal, dan unggah ulang.
- Unggah rekaman yang sudah ada (bagian 7a): satu atau banyak file, audio dan video, kemajuan dan lanjut-otomatis,
  pemeriksaan file, deteksi duplikat.
- Alur pemrosesan tahap 1 sampai 7 untuk satu rekaman dalam Main Brain.
- Halaman rekaman: summary lima lapis, transkrip, pemutar audio, klik poin untuk lompat ke menitnya.
- Concept map sederhana.
- Status pemrosesan dan tombol coba lagi.
- `usage_log` dan set uji tetap pertama.

**Selesai jika:** rekaman bahasa Indonesia 60 menit menghasilkan summary yang lulus rubrik dan dinilai
"berguna" oleh minimal tiga anggota tim, dan rekaman 3 jam selesai diproses tanpa campur tangan. File
unggahan MP3 dan M4A berdurasi 60 menit menghasilkan summary setara rekaman langsung, dan unggahan yang
diputus di tengah berhasil dilanjutkan.

### Fase 2 — Brain per topik (sekitar 2 minggu)

- Buat, ubah, hapus Private Brain. Tambah dan keluarkan rekaman.
- Tahap 5 lintas rekaman, tahap 8, summary dan peta tingkat brain.
- Main Brain: profil pengetahuan, preferensi summary, pemakaian sebagai konteks.
- Kamus istilah per brain dan koreksi transkrip.
- Umpan balik summary.

**Selesai jika:** brain berisi lima rekaman punya satu summary dan satu peta gabungan yang konsisten, dan
menambah rekaman keenam memperbaruinya tanpa memproses ulang audio.

**Status (16 November 2026):** potongan pertama dikerjakan: buat, ubah, dan hapus Private Brain (Main Brain tidak
bisa dihapus), menaruh dan mengeluarkan rekaman dari brain, halaman brain, serta tesnya (`tests/db/brains.test.ts`).
Potongan kedua juga selesai: summary dan peta gabungan per brain (tabel `brain_summaries`, alur `BrainPipeline`,
tombol "Susun ringkasan brain", tanda usang) dan konteks brain diperbarui dari hasilnya (tahap 8). Sudah diuji
untuk satu rekaman; uji lima rekaman untuk kriteria "Selesai jika" belum dilakukan.
Belum: penyesuaian summary tiap rekaman per brain, penggabungan konsep dengan embedding (tahap 5), profil dan
preferensi Main Brain, dan umpan balik summary (kamus istilah dan koreksi transkrip: lihat potongan ketiga; preferensi dan umpan balik summary: potongan keempat).

**Potongan ketiga (16 November 2026):** kamus istilah per brain (tabel `glossary_terms` dengan RLS dan tes, panel
di halaman brain) dan koreksi transkrip (tombol Koreksi di tiap bagian transkrip; teks asli tetap di `text`,
koreksi di `edited_text`). Kata yang diganti pengguna otomatis masuk kamus Main Brain sebagai istilah dengan ejaan
lain, hanya bila kalimat sebelum dan sesudahnya sama panjang dan paling banyak tiga kata berubah (angka dan kata
sangat pendek diabaikan). Kamus semua brain yang memuat rekaman dikirim sebagai petunjuk (`initial_prompt`) ke
Whisper; Deepgram nova-3 belum memakainya. Koreksi belum mengubah summary yang sudah ada: summary baru memakai
teks koreksi hanya bila rekaman diproses ulang (belum dibuat). Belum: profil dan preferensi Main Brain, umpan balik
summary, penggabungan konsep dengan embedding (tahap 5), tahap koreksi AI (tahap 2 bagian 8).

**Potongan keempat (16 November 2026):** preferensi summary dan umpan balik summary. Preferensi (`brains.summary_prefs`,
hanya di Main Brain): tingkat detail (ringkas, sedang, rinci) dan teks fokus (maks 300 huruf), diatur di halaman Main
Brain dan dimasukkan ke instruksi summary rekaman dan summary brain sebagai data yang hanya mengarahkan penekanan
(bentuk JSON dan aturan sumber tetap berlaku). Umpan balik (tabel `feedback`, RLS, satu penilaian per pengguna per
summary): "Berguna" atau "Kurang" dengan catatan, di halaman rekaman dan halaman brain, mencatat `PROMPT_VERSION`
supaya perubahan instruksi bisa dibandingkan. Penilaian belum dipakai otomatis untuk mengubah instruksi; dibaca
manual saat meninjau set uji. `PROMPT_VERSION` naik ke 2026-11-16.2. Belum: profil pengetahuan Main Brain,
penggabungan konsep dengan embedding (tahap 5), summary tiap rekaman per brain (tahap 6 per brain), tahap koreksi AI.

**Potongan keenam (20 November 2026): profil pengetahuan dan summary rekaman per brain.**
- Profil pengetahuan Main Brain: teks bebas "yang sudah saya kuasai" (maks 600 huruf) disimpan di `summary_prefs`
  bersama preferensi lain dan masuk ke instruksi summary sebagai data: hal yang sudah dikuasai tidak dijelaskan ulang
  (bagian 9, aturan penulisan). Konteks otomatis Main Brain (`context_summary`) tetap dipakai seperti sebelumnya.
- Summary tiap rekaman per brain (tahap 6 per brain): disusun saat diminta dari halaman rekaman ("Susun versi untuk
  brain ini"), tidak otomatis saat rekaman dimasukkan ke brain, supaya biaya terkendali. Bahannya ekstraksi yang sudah
  ada (tanpa memproses ulang audio), dengan konteks brain itu (nama, topik, deskripsi, konteks brain) dan preferensi
  pemilik. Pemeriksaan mutu (tahap 7) tidak dijalankan untuk versi ini. Disimpan di `summaries` dengan `brain_id` brain
  itu; status penyusunan di tabel `summary_jobs`. Mengeluarkan rekaman dari brain menghapus versinya. Halaman rekaman
  menampilkan pilihan versi (Main Brain atau brain lain yang memuatnya).
- Collective brain belum ada, jadi aturan 7 bagian 6 (summary collective tidak memakai Main Brain) baru berlaku di Fase 3.

**Potongan kelima (18 November 2026): penggabungan konsep per brain (tahap 5).** Saat "Susun ringkasan brain"
ditekan, langkah `gabung-konsep` di `BrainPipeline` menyatukan konsep dari peta tiap rekaman anggota ke tabel
`concepts` (dengan embedding `@cf/baai/bge-m3`, 1024 dimensi, pgvector), `concept_recordings` (konsep muncul di
rekaman mana), dan `relations`. Urutannya: nama atau ejaan lain yang sama persis (tanpa beda huruf besar) langsung
disatukan; sisanya diberi embedding dan dicocokkan ke konsep terdekat di brain itu: kemiripan kosinus minimal 0,92
disatukan, 0,82 sampai 0,92 dikonfirmasi AI dalam satu panggilan, di bawahnya menjadi konsep baru. Ambang ini
perkiraan awal dan perlu dikalibrasi dengan data nyata. Embedding hanya dihitung untuk konsep yang belum dikenal,
jadi menambah rekaman keenam hanya memproses konsep barunya (tanpa memproses ulang audio). Keterkaitan konsep ke
rekaman dan hubungan dibangun ulang setiap kali, dan konsep yang tidak lagi muncul di rekaman mana pun dihapus.
Peta di halaman brain kini digambar dari tabel ini (paling banyak 15 konsep, diurutkan menurut jumlah rekaman dan
hubungan), bukan dari peta buatan AI; bila belum ada, peta AI tetap dipakai. Kegagalan langkah ini tidak
menggagalkan summary brain. `relations` belum mencatat bukti per segmen (`evidence` menyusul).

Perbaikan release-gate (20 November 2026): pencarian konsep terdekat untuk penggabungan dihitung persis terhadap
konsep brain itu saja, tidak lewat indeks HNSW. Indeks HNSW mencakup semua brain, dan filter brain diterapkan setelah
indeks mengambil kandidat, sehingga konsep yang sama bisa tidak ditemukan saat database berisi banyak brain. Konsep
per brain berjumlah ratusan, jadi hitungan persis tetap cepat; indeks HNSW disimpan untuk pencarian lintas brain
(saran koneksi, Fase 3). Konfirmasi AI dikirim per kelompok 20 pasangan; balasan yang tidak dikenali dianggap
"berbeda" (sesuai aturan "bila ragu, anggap berbeda") tanpa mengulang langkah. Tulis konsep, keterkaitan, dan
hubungan dilakukan per kelompok, bukan satu pernyataan per baris. Menyusun ulang summary versi brain yang sama baru
bisa satu menit setelah penyusunan terakhir, supaya jatah Workers AI tidak habis karena klik berulang.

**Keputusan potongan kedua (16 November 2026):** summary tingkat brain disusun dari summary Main Brain tiap
rekaman anggota, bukan dari ekstraksi mentah, dan dijalankan saat tombol ditekan (bukan otomatis tiap rekaman
dimasukkan, supaya biaya terkendali). Disimpan di tabel `brain_summaries` (satu baris per brain: status, lima lapis
tingkat brain dengan rujukan ke rekaman, dan `context_summary` yang juga ditulis ke `brains` untuk dipakai sebagai
konteks AI). Penyesuaian summary tiap rekaman per brain (tahap 6 per brain) dan penggabungan konsep dengan embedding
(tahap 5) menyusul; peta gabungan untuk sementara disusun AI dari peta tiap rekaman. Ringkasan dianggap usang bila
anggota brain berubah atau ada summary rekaman yang lebih baru.

**Peta konsep (16 November 2026):** pemilik proyek sulit memahami peta lama. Tampilannya diganti: konsep pusat di
tengah, panah menunjukkan arah hubungan, menekan konsep menyorot hubungannya, konsep tanpa hubungan tidak digambar
terapung, dan di layar kecil kartu konsep (arti dan kalimat hubungan) menjadi cara membaca utama. Instruksi
summary meminta paling banyak 10 konsep bernama singkat, satu pusat, dan peta yang tersambung (`PROMPT_VERSION`
2026-11-16.1). Set uji tetap belum dijalankan ulang untuk instruksi ini.

### Fase 3 — Collective Brain dan saran koneksi (sekitar 2 minggu)

- Collective Brain, undangan anggota, tiga peran.
- Semua aturan hak akses di bagian 6 beserta tesnya.
- Saran koneksi (bagian 11).
- Pencarian di dalam brain.

**Selesai jika:** tes hak akses lulus untuk kedelapan aturan, dua pengguna bisa bekerja di satu collective
brain tanpa melihat data pribadi satu sama lain, dan saran koneksi dinilai relevan pada set uji.

**Mulai 20 November 2026, sebelum Fase 2 resmi ditutup.** Pemilik proyek memilih memulai Fase 3 dulu; uji rekaman
keenam untuk "Selesai jika" Fase 2 menyusul (Main Brain sudah berisi lima rekaman dengan summary dan peta gabungan;
release-gate penutup Fase 2 GO dengan catatan).

**Potongan pertama: Collective Brain, anggota, dan peran.** Keputusan:

1. Pembuat Collective Brain adalah pemilik tetapnya (`brains.owner_id`) dan tidak bisa dikeluarkan. Brain terikat
   workspace pembuat (setiap akun sudah punya satu). Anggota lain dicatat di `brain_members` dengan peran `owner`,
   `editor`, atau `viewer`, dan tidak otomatis menjadi anggota workspace.
2. Anggota bergabung lewat **tautan undangan** (`brain_invites`): peran `editor` atau `viewer`, berlaku 7 hari, bisa
   dicabut, dan bisa dipakai beberapa orang. Tidak lewat email karena SMTP sendiri belum ada, dan tidak mencari akun
   lewat alamat email supaya akun orang lain tidak bisa ditelusuri. Token hanya disimpan sebagai hash; menerima
   undangan lewat fungsi database `accept_brain_invite`, karena calon anggota belum bisa membaca brain-nya.
3. Hak per peran (aturan 3): `viewer` membaca brain, rekaman, transkrip, audio, summary versi brain itu, peta, dan
   kamus istilah. `editor` juga menaruh rekaman miliknya sendiri (aturan 4), menyusun summary dan peta brain, menyusun
   summary versi brain sebuah rekaman, dan mengelola kamus istilah. `owner` juga mengubah dan menghapus brain,
   mengelola anggota dan undangan, serta mengeluarkan rekaman siapa pun. Pemilik rekaman selalu boleh mengeluarkan
   rekamannya sendiri.
4. Yang tetap pribadi bagi pemilik rekaman: summary Main Brain dan Private Brain, rekap suara, umpan balik, serta
   menyunting transkrip dan nama pembicara. Anggota hanya membaca.
5. Aturan 7: summary rekaman versi Collective Brain disusun tanpa konteks Main Brain dan tanpa preferensi pribadi
   siapa pun, hanya dari ekstraksi netral dan konteks brain itu. Disusun otomatis saat rekaman yang sudah selesai
   diproses dimasukkan; summary dan peta tingkat brain disusun dari versi-versi itu.
6. Nama anggota terlihat oleh sesama anggota brain yang sama, tidak oleh orang lain.
7. Pemeriksaan hak akses berbasis brain dan rekaman memakai fungsi `SECURITY DEFINER` (`brain_role`,
   `can_read_brain`, `can_edit_brain`, `is_brain_owner`, `recording_shared_with_me`), seperti fungsi workspace, supaya
   kebijakan antartabel tidak saling memanggil tanpa henti.

Saran koneksi (bagian 11) dan pencarian di dalam brain menyusul di potongan berikutnya.

**Status potongan pertama (20 November 2026): selesai dibangun.** Migrasi `0018_collective_brains` (tabel
`brain_members` dan `brain_invites`, fungsi hak akses, pemicu kepemilikan) dan `0019_collective_access` (kebijakan RLS
per peran untuk rekaman dan semua turunannya) sudah diterapkan ke Neon. Tes `tests/db/collective.test.ts` membuktikan
aturan 1 sampai 5 dan 7 dengan empat pengguna (pemilik, editor, viewer, orang luar). Aturan 6 menunggu saran koneksi;
aturan 8 tetap dijaga rute audio yang membaca lewat RLS. Tampilan: pilihan jenis brain saat membuat brain, panel
anggota dan tautan undangan, halaman `/undangan/[token]` (tamu masuk dulu lalu kembali lewat `next` yang dibatasi
ke tautan undangan), halaman brain dan rekaman yang menyesuaikan peran (anggota hanya membaca). Rekaman yang
dimasukkan ke Collective Brain langsung disusun versi timnya; sudah dicoba dengan AI sungguhan. Uji dua akun
(21 November 2026) lulus: akun kedua bergabung sebagai editor, melihat rekaman, audio, versi tim, dan ringkasan brain,
sedangkan aksi pemilik ditolak dan data pribadi pemilik tidak terlihat.

**Potongan kedua: saran koneksi (bagian 11).** Keputusan:

1. Setiap rekaman punya satu embedding (`recording_embeddings`, `@cf/baai/bge-m3`) dari bahan netral: judul rekaman,
   judul bagian, poin kunci, dan nama konsep hasil ekstraksi. Bukan dari summary, karena summary disesuaikan dengan
   Main Brain pemiliknya. Karena bahannya netral dan hasilnya selalu sama, embedding boleh dihitung dan disimpan oleh
   siapa pun yang boleh membaca rekaman itu, dan dibaca dengan aturan yang sama dengan rekamannya.
2. Saran berbentuk "masukkan rekaman ini ke brain Y". Kandidat hanya brain yang boleh disunting pengguna (Private
   Brain miliknya, Collective Brain tempat ia `editor`/`owner`), bukan Main Brain, belum memuat rekaman itu, dan belum
   pernah diterima atau ditolak untuk rekaman itu. Kemiripan sebuah brain adalah kemiripan kosinus tertinggi antara
   embedding rekaman dan konsep gabungan brain itu atau rekaman lain di dalamnya. Semua dihitung lewat kueri atas nama
   pengguna, sehingga Row Level Security menjamin aturan 6: brain dan isi yang tidak boleh ia lihat tidak pernah
   menjadi kandidat.
3. Kandidat dengan kemiripan minimal 0,55, paling banyak tiga per rekaman, diperiksa AI dalam satu panggilan: benar
   terkait atau hanya mirip kata. AI menulis topik bersama dan alasan satu kalimat (divalidasi Zod). Ambang ini
   perkiraan awal dan perlu dikalibrasi dengan data nyata.
4. Dijalankan otomatis di akhir pemrosesan rekaman (langkah yang tidak menggagalkan rekaman), dan lewat tombol
   "Cari saran koneksi" di halaman rekaman. Rekaman di brain kandidat yang belum punya embedding dihitung saat itu,
   paling banyak 40 per kali.
5. Saran tampil sebagai kartu di halaman rekaman, hanya untuk pemilik rekaman: "Rekaman ini membahas X yang juga ada di
   brain Y. Hubungkan?" Menerima memasukkan rekaman ke brain itu (untuk Collective Brain, versi timnya langsung
   disusun). Penolakan disimpan, sehingga saran yang sama tidak muncul lagi.

**Status potongan kedua (22 November 2026): selesai dibangun.** Migrasi `0020_connection_suggestions`
(`recording_embeddings`, `link_suggestions`) sudah diterapkan ke Neon. Tes `tests/db/connections.test.ts` membuktikan
aturan 6: brain orang lain dan Collective Brain tempat pengguna hanya `viewer` tidak pernah menjadi kandidat, saran
hanya terlihat pemiliknya, dan saran yang diterima atau ditolak tidak muncul lagi. Dicoba dengan AI sungguhan pada lima
rekaman pemilik proyek: kemiripan antar-rekaman yang topiknya berbeda 0,35 sampai 0,48, sehingga ambang 0,55 tidak
menghasilkan saran keliru; pemeriksa AI menolak pasangan yang tidak terkait. Ambang belum diuji pada rekaman yang benar
bertopik sama. Ditemukan dan diperbaiki saat uji: halaman gagal (500) ketika Neon Auth memperbarui sesi lewat cookie di
tengah render halaman (sekitar sekali sehari, juga di produksi); kini pengguna dialihkan sebentar ke
`/api/sesi/segarkan` lalu kembali ke halaman yang sama.

**Potongan ketiga: pencarian di dalam brain (22 November 2026).** Keputusan:

1. Kotak pencarian di halaman brain mencari di tiga tempat, hanya untuk rekaman yang ada di brain itu: transkrip
   (termasuk koreksi pemilik), judul rekaman, dan konsep gabungan brain (nama, arti, ejaan lain).
2. Pencarian kata (full-text Postgres, konfigurasi `simple` karena belum ada kamus bahasa Indonesia bawaan), dengan
   awalan kata: "angg" menemukan "anggaran". Setiap kata harus muncul. Indeks GIN pada teks transkrip supaya tetap cepat
   untuk rekaman panjang. Pencarian makna (embedding) belum, bisa ditambah kelak.
3. Semua kueri atas nama pengguna, jadi Row Level Security menentukan apa yang ditemukan: anggota Collective Brain
   menemukan transkrip rekaman bersama di brain itu, tetapi tidak rekaman lain pemiliknya.
4. Hasil transkrip menampilkan potongan kalimat dengan kata yang cocok disorot, judul rekaman, dan cap waktu. Mengklik
   membuka halaman rekaman dengan transkrip terbuka dan bagian itu disorot; cap waktunya bisa diputar.
5. Paling banyak 30 hasil transkrip, 10 konsep, dan 10 rekaman per pencarian.

**Status potongan ketiga: selesai dibangun.** Migrasi `0022_transcript_search` (indeks GIN) sudah diterapkan. Tes
`tests/db/search.test.ts` membuktikan awalan kata, teks yang sudah dikoreksi, batas satu brain, dan hak akses (anggota
menemukan isi brain bersama; orang luar dan anggota tidak menemukan Private Brain pemilik). Dicoba di browser dengan
data pemilik proyek.

**Sisa untuk menutup Fase 3:** menilai relevansi saran koneksi pada set uji berisi rekaman yang benar bertopik sama
(sekaligus kalibrasi ambang 0,55), lalu release-gate penutup.

### Fase 3b — Bahasa antarmuka dan mode terang/gelap (sekitar 1 minggu, setelah Fase 3 selesai)

Rincian di bagian 22. **Dimulai 23 November 2026 atas permintaan pemilik proyek**, sebelum Fase 3 resmi ditutup (uji
relevansi saran koneksi masih menunggu rekaman bertopik sama). Potongan pertama: mode terang/gelap; potongan kedua:
bahasa antarmuka.

**Status 23 November 2026:** kedua potongan selesai, release-gate GO dengan catatan (2 MEDIUM sudah diperbaiki),
dan sudah di-merge ke `main` serta live di produksi (commit `ad32628`). Temuan LOW tercatat di
`docs/RELEASE_REPORT.md`.
- Teks bahasa Indonesia di kode menjadi kunci kamus (`t("…")`, gaya gettext); kamus Inggris di `src/lib/i18n/en.ts`.
  Bentuk jamak Inggris ditulis `{n:link|links}`. Tes `i18n.test.ts` mengumpulkan semua teks antarmuka dari kode dan
  gagal bila ada yang belum diterjemahkan, terjemahan yang tidak terpakai, atau `{nama}` yang berbeda.
- Pesan galat rute API tetap dikirim dalam bahasa Indonesia dan diterjemahkan di browser lewat kamus yang sama.
- Contoh hasil di halaman depan tetap bahasa Indonesia karena memperlihatkan summary, yang memang berbahasa Indonesia.
- Ikon Pengaturan di header kini tampil di semua ukuran layar (sebelumnya hanya di HP).

- Bahasa antarmuka Indonesia dan Inggris, awalnya mengikuti perangkat, bisa diubah dan tersimpan di akun.
- Mode terang/gelap: pilihan Terang atau Gelap yang tersimpan per perangkat; sebelum memilih, mengikuti perangkat.
- Halaman Pengaturan dari menu akun, ditambah tombol cepat tema di header (bahasa hanya di Pengaturan).

**Selesai jika:** semua teks antarmuka tersedia dalam dua bahasa (tes memastikan tidak ada kunci teks yang hilang),
pengguna baru mendapat bahasa perangkatnya, pilihan bahasa ikut ke perangkat lain setelah login, mode gelap terbaca
baik di semua halaman termasuk peta pengetahuan, dan tidak ada kedipan tema saat halaman dimuat.

### Fase 4 — Mutu dan bahasa daerah (sekitar 1–2 minggu)

- Uji bahasa daerah dan keputusan per bahasa (bagian 10).
- Format summary per jenis sesi, mind map, pemisahan pembicara untuk interview.
- Penyempurnaan instruksi AI berdasarkan umpan balik dan set uji.
- Pastikan kebijakan data penyedia AI sudah aman, dan aktifkan paket Workers Paid bila jatah gratis tidak cukup, sebelum memproses rekaman asli yang sensitif.

**Selesai jika:** tiap bahasa daerah punya status tertulis, dan skor rubrik rata-rata set uji naik dibanding Fase 1.

**Dimulai 23 November 2026** (Fase 3 belum resmi ditutup, lihat statusnya). Urutan: format per jenis sesi dan mind map
(bagian 23), lalu set uji dan skor rubrik, uji bahasa daerah (menunggu rekaman dari pemilik proyek), dan kebijakan
data penyedia AI.

**Keputusan pemilik proyek, 24 November 2026** (selama aplikasi masih fase testing):
- **Uji bahasa daerah tidak dikerjakan** untuk saat ini. Rekaman berbahasa Jawa dan Sunda tetap ditranskripsi
  Whisper seperti sekarang (bagian 19).
- **Model AI tetap gemma lewat Workers AI.** Penggantian ke model frontier direncanakan, tetapi masih lama. Saat itu
  set uji (bagian 24) dipakai untuk membandingkan model baru dengan gemma, termasuk ekstraksi ulang.
- **Workers Paid tidak diaktifkan.** Jatah gratis 10.000 neuron per hari dipakai bersama oleh aplikasi dan set uji.
  Set uji dijalankan hemat: satu atau dua kali jalan, sekitar 2.300 neuron per kali untuk 6 rekaman.
- **Akibatnya, syarat "Selesai jika" Fase 4 di atas tidak dipakai saat ini.** Status bahasa daerah dan kenaikan skor
  rubrik dipindah ke saat model diganti. Fase 4 yang dikerjakan sekarang: format per jenis sesi dan mind map
  (selesai, live), set uji dan skor rubrik (selesai), kebijakan data penyedia AI (Deepgram selesai; Gemini menunggu
  keputusan).

### Fase 5 — Pemakaian di HP (dijadwalkan setelah Fase 4)

- Bisa dipasang ke layar utama HP (PWA) dan tampilan yang nyaman di layar kecil.
- Keputusan: perlu aplikasi native untuk perekaman latar belakang atau tidak, berdasarkan keluhan nyata tim.

### Fase 6 — Link berbagi publik (usulan, setelah Fase 5)

- Link view only berisi summary dan peta pikiran sebuah rekaman, dengan masa berlaku 1 jam sampai 30 hari.
  Rinciannya di bagian 27.
- Selesai jika: link bisa dibuat, dibuka tanpa login, dicabut, dan berhenti terbuka saat kedaluwarsa. Data yang
  kedaluwarsa dibersihkan otomatis. Tes hak akses link lulus, dan release-gate GO.

## 15. Struktur folder

Susunan folder yang berlaku ada di `docs/ARSITEKTUR.md` bagian 3 dan `docs/PANDUAN-KODE.md`. Tabel database yang berlaku
ada di `docs/DATABASE.md`; daftar tabel di bagian 5 adalah rancangan awal.

## 16. Cara kerja selama pengembangan

Perlengkapan yang sudah terpasang di proyek ini:

| Perlengkapan | Kapan dipakai |
|---|---|
| `graphify` | Sebelum menjawab pertanyaan tentang kode. Jalankan `graphify update .` setelah mengubah kode. Peta pertama dibuat setelah Fase 0 menghasilkan kode. |
| `release-gate` | Di akhir setiap fase dan sebelum push ke branch utama atau deploy. Hasilnya di `docs/RELEASE_REPORT.md`. |
| 7 agent review di `.claude/agents/` | Dipanggil oleh `release-gate`, atau sendiri-sendiri setelah perubahan besar (misalnya `database-reviewer` setelah migrasi). |
| `/code-review`, `/security-review`, `/simplify` (bawaan) | Setelah tiap fitur selesai, sebelum commit. |

Plugin yang disarankan dan dipasang oleh pengguna lewat kartu di aplikasi: `frontend-design` (mutu tampilan),
`Security Guidance` (peringatan keamanan saat menulis kode), `Cloudflare` (Workers, Next.js di Cloudflare, wrangler), dan `neon` (Postgres Neon, termasuk Neon Auth).

Aturan kerja:

1. Satu fitur satu branch. Commit kecil dengan pesan yang menjelaskan alasannya.
2. Perubahan skema selalu lewat file migrasi, dan setiap tabel baru langsung diberi aturan hak akses beserta tesnya.
3. Setiap instruksi AI disimpan sebagai file bernomor versi di `src/lib/ai/prompts/`. Mengubahnya wajib menjalankan set uji.
4. Keluaran AI selalu divalidasi skema. Yang gagal validasi diulang, tidak disimpan.
5. Tidak ada rahasia di kode atau commit. Contoh variabel ada di `.env.example`.
6. Fase tidak ditutup sebelum "Selesai jika" terpenuhi dan `release-gate` memberi GO.

## 17. Risiko

| Risiko | Dampak | Penanganan |
|---|---|---|
| Transkripsi bahasa daerah buruk | Summary salah untuk sesi berbahasa daerah | Penanda ragu, koreksi manual, kamus istilah, status per bahasa di Fase 4 |
| Pengubahan file unggahan gagal untuk format tertentu atau terlalu berat di HP | Unggahan tidak bisa diproses | Uji teknis 3 dengan file nyata dari beberapa HP, daftar format yang dibatasi, pesan penolakan yang jelas |
| Perekaman di HP terputus saat layar terkunci | Rekaman hilang sebagian | Potongan 5 menit yang langsung diunggah, Wake Lock, jalur unggah file |
| Jatah gratis Workers AI habis atau berubah | Pemrosesan berhenti | Lapisan penyedia yang bisa diganti, `usage_log`, batas harian, paket Workers Paid |
| Mutu summary bahasa Indonesia dari model Workers AI kurang | Nilai utama produk tidak tercapai | Uji teknis 4 di Fase 0, tahap summary akhir bisa dipindah ke penyedia lain |
| vinext masih beta: fitur Next.js bisa belum didukung atau berubah | Pengerjaan ulang | Deploy ke Cloudflare sejak awal Fase 0, kunci versi lewat package-lock, cadangan adapter OpenNext |
| Summary mengarang isi | Pengguna kehilangan kepercayaan | Rujukan cap waktu wajib, pemeriksaan mutu, butir tanpa sumber dibuang |
| Data pribadi bocor antar-pengguna | Pelanggaran kepercayaan tim | Row Level Security dengan tes, pemisahan hasil netral dan per brain |
| Peta pengetahuan berantakan saat brain membesar | Sulit dibaca | Penyatuan konsep, batas jumlah konsep yang ditampilkan, tampilan bertingkat |
| Data sensitif masuk ke penyedia sebelum kebijakannya dipastikan | Rekaman dipakai melatih model | Larangan di bagian 12, verifikasi kebijakan di Fase 0 |
| Kuota gratis Deepgram dan Gemini dipakai untuk rekaman asli | Isi rekaman atau rekap dipakai penyedia untuk meningkatkan model | Keputusan bagian 19 dan 20: hanya rekaman contoh selama uji coba; matikan pemakaian data sebelum rekaman asli |

## 18. Keputusan yang masih terbuka

Diputuskan paling lambat pada fase yang disebut.

1. Model transkripsi dan model summary di Workers AI, atau penyedia lain untuk summary akhir — Fase 0, dari hasil uji teknis.
2. Tempat mengubah dan memotong file unggahan (browser atau Cloudflare Containers) dan batas akhir ukuran serta durasi — Fase 0.
3. Domain — sebelum Fase 3. Nama produk sudah diputuskan: Soedirman-Talx. **Sementara (keputusan pemilik, 26 November
   2026):** tetap memakai domain `workers.dev` dari Cloudflare selama fase testing.
4. Pemisahan pembicara — **diputuskan 15 November 2026**: Deepgram nova-3 (bagian 19).
5. Rekap suara — **diputuskan 15 November 2026**: satu narator, dibuat saat diminta, Gemini Flash TTS (bagian 20).
6. Aplikasi native atau cukup PWA — Fase 5.
7. Model AI pengganti gemma (model frontier) — direncanakan pemilik proyek, belum dijadwalkan (keputusan 24 November 2026).

## 19. Fitur baru: pemisahan pembicara

Status: **dikerjakan 15 November 2026** (branch `fase-1`), diuji lokal dengan rekaman dialog dua orang. Rekaman berbahasa Indonesia atau deteksi otomatis yang direkam langsung atau diunggah sebagai file besar memakai tata letak **satu aliran**: potongan adalah irisan berurutan dari satu berkas dan ditranskripsi Deepgram sekaligus, sehingga label pembicara konsisten. Gabungan beberapa file tetap berdiri sendiri; pembicaranya dikenali per file dan disatukan pengguna dengan memberi nama yang sama.

### Keputusan

| Hal | Keputusan |
|---|---|
| Penyedia | **Deepgram nova-3 lewat API Deepgram langsung** (bukan lewat Workers AI, yang tidak mendukung bahasa Indonesia). Bahasa Indonesia didukung, pemisahan pembicara termasuk harga. |
| Biaya | Kredit gratis $200 tanpa kartu dan tanpa kedaluwarsa, sekitar 775 jam audio. Setelah itu $0,0043 per menit (sekitar Rp4.300 per jam). Dicek dari halaman harga Deepgram, 15 November 2026. |
| Bahasa Jawa dan Sunda | Tidak didukung Deepgram. Rekaman yang bahasanya dipilih Jawa atau Sunda tetap ditranskripsi Whisper, tanpa label pembicara; pengguna bisa menandai pembicara manual. |
| Kebijakan data | **Diubah 24 November 2026 atas permintaan pemilik proyek:** semua panggilan Deepgram memakai opsi keluar dari program peningkatan model (`mip_opt_out=true`), jadi audio rekaman tidak dipakai Deepgram untuk melatih modelnya. (Sebelumnya: ikut program selama uji coba, wajib keluar sebelum rekaman asli yang sensitif.) Bila harga Deepgram berbeda untuk yang keluar dari program, perbedaan itu diterima. |
| Kunci API | `DEEPGRAM_API_KEY` sebagai secret Worker, dibuat pemilik proyek di akun Deepgram. |

Pemilihan penyedia per rekaman: bahasa Indonesia atau "deteksi otomatis" memakai Deepgram; Jawa dan Sunda memakai
Whisper. Lapisan penyedia AI (`src/lib/ai`) mendapat `Transcriber` kedua, sehingga alur pemrosesan tidak berubah.

### Tujuan

Dalam satu rekaman dengan beberapa orang (interview, rapat, diskusi), pengguna bisa melihat dan mendengar apa
yang disampaikan masing-masing orang secara terpisah, termasuk kekhawatiran (concern), usulan, dan pertanyaan
tiap orang.

### Yang dilihat pengguna

1. **Transkrip berlabel pembicara.** Setiap bagian transkrip diberi label "Pembicara 1", "Pembicara 2", dan
   seterusnya, dengan warna berbeda.
2. **Memberi nama pembicara.** Pengguna mengganti label menjadi nama ("Pak Kades", "Bu Sri"). Nama itu dipakai di
   seluruh halaman dan di summary.
3. **Ringkasan per pembicara.** Satu kartu per orang berisi: pokok yang disampaikan, kekhawatiran, usulan, dan
   pertanyaan, masing-masing dengan cap waktu sumber.
4. **Dengar satu pembicara saja.** Pemutar bisa memutar berurutan hanya bagian-bagian yang diucapkan satu orang,
   melompati yang lain.
5. **Summary utama** menyebut siapa mengusulkan atau memutuskan apa, memakai nama yang sudah diberikan pengguna.

### Kendala teknis

- Whisper di Workers AI **tidak** memisahkan pembicara.
- nova-3 di Workers AI memisahkan pembicara tetapi **tidak** mendukung bahasa Indonesia (uji teknis 2).
- Jadi pemisahan pembicara membutuhkan salah satu dari:
  - **Penyedia transkripsi lain** yang mendukung bahasa Indonesia dan pemisahan pembicara sekaligus, misalnya
    ElevenLabs Scribe (menurut halamannya: bahasa Indonesia akurasi tinggi, bahasa Jawa akurasi sedang, bahasa
    Sunda tidak disebut; sekitar $0,40 per jam audio, belum diverifikasi), AssemblyAI, Deepgram langsung, atau
    Speechmatics. Audio dikirim ke luar Cloudflare, jadi kebijakan data penyedia itu harus diperiksa dulu.
  - **Penandaan manual** oleh pengguna (memilih bagian transkrip lalu menandai pembicaranya). Gratis, tetapi
    melelahkan untuk rekaman panjang.
  - **Tebakan AI dari teks** (siapa berbicara berdasarkan isi kalimat). Murah, tetapi tidak bisa diandalkan dan
    tidak disarankan sebagai satu-satunya cara.

### Perubahan data (rancangan)

- `recording_speakers`: rekaman, label asal (S1, S2), nama tampilan, warna.
- `transcript_segments.speaker`: label pembicara per segmen.
- Lapis summary baru `perPembicara`: daftar orang dengan pokok, kekhawatiran, usulan, dan pertanyaan bersumber.
- Hak akses mengikuti rekaman (pemilik rekaman), dengan tes RLS seperti tabel rekaman lain.

## 20. Fitur baru: rekap suara

Status: **dikerjakan 15 November 2026** (branch `fase-1`), diuji lokal. Disimpan sebagai WAV 24 kHz di R2 (bukan MP3, karena Worker tidak punya penyandi MP3), dengan jeda 0,6 detik antarparagraf. Suara bawaan Gemini "Sulafat"; menunggu uji dengar tim.

### Keputusan

| Hal | Keputusan |
|---|---|
| Gaya | Satu narator, rekap 2 sampai 3 menit. |
| Kapan dibuat | Saat pengguna menekan tombol di halaman rekaman, tidak otomatis. |
| Penyedia suara | **Gemini Flash TTS** (Google AI Studio). Gaya baca diarahkan lewat instruksi (santai, hangat, tempo sedang). Ada kuota gratis; tingkat berbayar sekitar $0,04 per rekap 3 menit (dicek dari halaman harga Gemini API, 15 November 2026; harga keluaran audio naik dua kali lipat mulai 1 Januari 2027). |
| Kebijakan data | Selama uji coba, kuota gratis dipakai (Google memakai isinya untuk meningkatkan produk). **Sebelum memproses rekaman asli yang sensitif**, pindah ke tingkat berbayar yang tidak memakai isinya. |
| Kunci API | `GEMINI_API_KEY` sebagai secret Worker, dibuat pemilik proyek di Google AI Studio. |

### Tujuan

Setiap summary bisa didengarkan sebagai rekap suara berdurasi pendek, dengan suara yang enak didengar dan tidak
terdengar seperti mesin, untuk didengar sambil berkendara atau berjalan.

### Cara kerja (rancangan)

1. **Naskah lisan.** AI menulis ulang summary menjadi naskah untuk didengar, bukan dibaca: kalimat pendek,
   kata penghubung antarbagian ("Pertama", "Yang belum diputuskan"), angka ditulis seperti diucapkan
   ("sembilan puluh lima juta rupiah"), tanpa daftar berpoin dan tanpa cap waktu. Isinya tetap hanya dari summary
   yang sudah lolos pemeriksaan sumber.
2. **Suara.** Naskah diubah menjadi suara dengan text-to-speech neural berbahasa Indonesia, dengan jeda alami
   antarbagian. Berkas MP3 disimpan di R2.
3. **Pemutar** di halaman rekaman, di atas summary, dengan tombol unduh. Kecepatan putar bisa diatur.
4. Bila summary berubah (diproses ulang atau disunting), rekap suara dibuat ulang.

### Agar terdengar manusiawi

- Naskah ditulis untuk telinga (lihat langkah 1); ini sama pentingnya dengan pilihan suara.
- Memakai suara neural kelas tertinggi yang tersedia untuk bahasa Indonesia, dengan pengaturan jeda dan intonasi.
- Uji dengar oleh tim pada beberapa pilihan suara sebelum memilih satu sebagai bawaan.

### Kendala teknis

- Workers AI **tidak** punya suara bahasa Indonesia: MeloTTS tidak mencakup bahasa Indonesia, dan Aura hanya
  Inggris dan Spanyol (dicek 15 November 2026).
- Jadi rekap suara membutuhkan penyedia luar, misalnya ElevenLabs (paling natural, sekitar $0,08 per 1.000
  karakter, belum diverifikasi), Google Cloud Text-to-Speech Chirp 3 HD (mendukung `id-ID`; harga belum dicek),
  Azure Speech (suara neural `id-ID`, ada jatah gratis bulanan), atau OpenAI TTS.
- Yang dikirim ke penyedia hanya naskah rekap, bukan audio rekaman asli.
- Bahasa Jawa dan Sunda: tidak ada penyedia di atas yang menyebut suara Jawa atau Sunda, jadi rekap selalu dalam
  bahasa Indonesia, sesuai aturan summary di bagian 10.

### Perkiraan biaya (kasar, belum diverifikasi)

Rekap 2 sampai 3 menit sekitar 2.000 sampai 3.000 karakter. Dengan ElevenLabs itu sekitar $0,16 sampai $0,24
(Rp2.600 sampai Rp4.000) per rekap; dengan Google atau Azure jauh lebih murah.

### Kebijakan data Gemini (dicek 24 November 2026, belum diputuskan)

Dari ketentuan Gemini API (berlaku 23 Maret 2026) dan halaman harganya:
- **Tingkat gratis:** prompt dan respons, di sini naskah rekap yang disusun dari summary rekaman, dipakai Google untuk
  meningkatkan produk. Data bisa dibaca peninjau manusia setelah dilepas dari akun dan API key. Ketentuannya meminta
  agar informasi sensitif, rahasia, atau pribadi tidak dikirim ke tingkat gratis.
- **Tingkat berbayar:** prompt dan respons tidak dipakai untuk meningkatkan produk. Data hanya dicatat sementara untuk
  deteksi penyalahgunaan dan kewajiban hukum.
- **Penentu berbayar:** project Google Cloud pemilik API key punya akun Cloud Billing yang aktif.
- Tidak ada ketentuan khusus untuk text-to-speech.

Selama uji coba dengan rekaman contoh, tingkat gratis masih sesuai keputusan awal bagian 17. **Sebelum rekap suara
dipakai untuk rekaman asli yang sensitif**, pemilik proyek perlu mengaktifkan Cloud Billing pada project API key Gemini,
atau menonaktifkan rekap suara untuk rekaman tersebut.

**Keputusan pemilik proyek, 24 November 2026:** tetap memakai tingkat gratis selama aplikasi masih fase testing.

## 21. Catatan uji dari pemilik proyek

- 15 November 2026: perekaman mikrofon di halaman Rekam sudah dicoba pemilik proyek dan berhasil.
- Uji bahasa Jawa dan Sunda akan dilakukan pemilik proyek dengan rekaman asli.
- 24 November 2026, uji di HP Android (daftar uji bagian 25):
  - rekam 1 menit dengan layar menyala: aman;
  - kunci layar 30 detik, pindah aplikasi, dan mematikan Wi-Fi serta data: perekaman tetap berjalan, dan tidak muncul
    pemberitahuan "berhenti lebih awal" (sesuai harapan, karena perekaman memang tidak terputus);
  - iPhone belum dicoba.
- 24 November 2026: rekaman 53 menit macet di "Menyusun ringkasan: bagian 6 dari 6". Penyebab dan perbaikannya di
  bagian 26.
- 24 November 2026: tombol "Pasang aplikasi" tidak muncul. Penyebabnya manifest berada di `<body>` (lihat bagian 25).

## 22. Fitur baru: bahasa antarmuka dan mode terang/gelap

Disepakati dengan pemilik proyek lewat tanya jawab, 22 November 2026. Dikerjakan sebagai Fase 3b, setelah Fase 3.

### Bahasa antarmuka

1. **Bahasa yang tersedia:** Indonesia dan Inggris. Semua teks antarmuka dikumpulkan di satu tempat (berkas kamus per
   bahasa), sehingga bahasa lain bisa ditambah kelak tanpa merombak kode.
2. **Cakupan:** hanya antarmuka (menu, tombol, label, pesan galat, email bila ada). Summary, peta, transkrip, dan rekap
   suara tetap bahasa Indonesia, sesuai keputusan terkunci di bagian 2.
3. **Bahasa awal:** mengikuti bahasa perangkat (header `Accept-Language` browser). Bila bukan Indonesia atau Inggris,
   dipakai bahasa Indonesia.
4. **Penyimpanan:** pilihan bahasa disimpan di akun (`profiles.locale`), jadi ikut ke semua perangkat begitu login.
   Sebelum login, dipakai bahasa perangkat atau pilihan terakhir di perangkat itu (cookie).
5. **Gaya:** bahasa Indonesia tetap santai seperti di bagian 2 (link, upload, copy, password, viewer). Bahasa Inggris
   memakai istilah yang sama dengan produk sejenis (Record, Upload, Brain, Invite link).
6. **Halaman sebelum login** (depan, masuk, daftar, undangan) ikut bahasa perangkat, dengan pilihan bahasa kecil di
   halaman masuk dan daftar.
7. **Tanggal dan angka** diformat sesuai bahasa (`Intl` dengan `id-ID` atau `en-US`).
8. **Pesan dari server** (rute API) juga diterjemahkan. Rute mengirim teks Indonesia; browser menerjemahkannya dengan
   kamus yang sama, sehingga mengikuti bahasa yang sedang tampil.

### Mode terang dan gelap

1. **Pilihan:** hanya "Terang" dan "Gelap" (diubah pemilik proyek 23 November 2026; opsi "Ikuti perangkat" dihapus).
   Mengikuti mode perangkat hanya berlaku saat pertama kali membuka web, sebelum pengguna memilih apa pun.
2. **Penyimpanan:** per perangkat (cookie), sehingga HP dan laptop bisa berbeda. Tidak disimpan di akun.
3. **Tanpa kedipan:** tema ditentukan sebelum halaman digambar (dari cookie dan `prefers-color-scheme`), sehingga tidak
   ada kilatan terang saat membuka halaman dalam mode gelap.
4. **Cakupan:** semua halaman, termasuk sebelum login, peta pengetahuan (SVG), pemutar audio, kartu, dan formulir.
   Warna merek (nila dan kunyit) diberi pasangan gelap dengan kontras minimal WCAG AA.

### Letak pengaturan

- **Halaman Pengaturan** (`/pengaturan`) dari menu akun di header: bahasa dan tema, dan kelak pengaturan lain.
- **Tombol cepat di header:** hanya ikon tema (berganti Terang ↔ Gelap). Bahasa diatur di halaman Pengaturan saja
  (diubah pemilik proyek 23 November 2026). Halaman sebelum login tetap punya pilihan bahasa kecil (poin 6), karena
  Pengaturan baru bisa dibuka setelah login.

### Di luar cakupan

- Summary atau peta dalam bahasa Inggris (butuh uji mutu ulang; bisa diputuskan terpisah).
- Bahasa daerah untuk antarmuka.

## 23. Fase 4: format per jenis sesi dan mind map

Disepakati dengan pemilik proyek 23 November 2026: Fase 4 dimulai dari format per jenis sesi; mind map berupa pohon
dari topik utama, ditambahkan sebagai pilihan tampilan di samping peta konsep (peta konsep tetap ada).

### Bagian khusus per jenis sesi

Menambah susunan dari bagian 9 ("Format per jenis sesi") di atas lima lapis summary yang sudah ada.

| Jenis sesi | Bagian khusus | Isi |
|---|---|---|
| Pembelajaran | Uji pemahaman | 3 sampai 6 pertanyaan ala catatan Cornell, jawabannya tersembunyi sampai dibuka, dengan cap waktu |
| Interview | Tema dan kutipan | 2 sampai 6 tema; tiap tema berisi ringkasan dan kutipan asli narasumber (nama pembicara dari transkrip), ditambah perbedaan pendapat bila ada |
| Rapat | Pembagian tugas | Tabel tugas: apa, siapa, tenggat (persis seperti di transkrip; kosong bila tidak disebut). Menggantikan daftar "Tugas" di tindak lanjut |
| Lainnya | Tidak ada | |

- **Disusun AI dalam satu panggilan terpisah** setelah summary (tahap 6b), dari hasil ekstraksi dan summary yang
  sudah ada. Kegagalannya tidak menggagalkan summary: rekaman tetap selesai, hanya tanpa bagian khusus.
- **Disimpan di `summaries.layers.khusus`** (opsional), sehingga tidak perlu tabel atau migrasi baru dan ikut aturan
  hak akses summary yang sudah ada.
- **Summary versi brain** juga mendapat bagian khusus, disusun bersama versinya.
- **Rekaman lama** (sebelum fitur ini): pemilik melihat tombol "Tambahkan …" untuk menyusunnya sekali, tanpa
  memproses ulang audio.
- Setiap butir wajib bersumber nomor segmen, seperti butir summary lain; butir tanpa sumber yang sah dibuang.

### Mind map

- Disusun dari summary tanpa AI: pusat = judul rekaman, cabang = topik di "Rincian per topik", ranting = kalimat
  penjelasan tiap topik, ditambah cabang "Tindak lanjut" bila ada. Rekaman lama langsung punya mind map.
- Di bagian Peta pengetahuan ada pilihan tampilan **Peta konsep** dan **Mind map**. Cabang bisa dibuka dan ditutup,
  dan tiap cabang punya cap waktu ke rekaman.

**Status 23 November 2026:** selesai, release-gate GO dengan catatan (3 MEDIUM sudah diperbaiki), di-merge ke `main`
dan live di produksi (commit `64aa21b`). Temuan LOW tercatat di `docs/RELEASE_REPORT.md`.
Diuji di browser pada rekaman nyata: uji pemahaman (pembelajaran, 5 pertanyaan), tema dan kutipan (interview), rapat
tanpa tugas (tabel tidak tampil), dan mind map. Teks progres pemrosesan kini juga diterjemahkan.

## 24. Fase 4: set uji dan skor rubrik

Disepakati dengan pemilik proyek 23 November 2026.

- **Cara jalan:** skrip `evals/set-uji.ts` dijalankan dari laptop (`npm run eval`). Skrip memanggil Workers AI lewat
  REST API Cloudflare dengan token khusus Workers AI milik pemilik proyek, yang ia taruh sendiri di `.env.local`
  (`SET_UJI_CF_ACCOUNT_ID`, `SET_UJI_CF_API_TOKEN`). Namanya sengaja bukan `CLOUDFLARE_*`, karena dev server
  membaca `.env.local` dan akan memakai `CLOUDFLARE_API_TOKEN` untuk login. Token ini hanya berizin Workers AI, jadi
  dev server gagal menyala (ditemukan 24 November 2026). Panggilan tetap lewat `src/lib/ai/` (adaptor REST untuk
  `AiRunner`), dan tidak ada yang ditambahkan ke aplikasi produksi.
- **Set uji:** semua rekaman berstatus selesai yang berdurasi minimal 1 menit, dicatat di `evals/set-uji.json`
  (id rekaman dan judul). Rekaman baru bisa ditambahkan ke daftar itu.
- **Hanya membaca:** skrip menyusun ulang summary dari hasil ekstraksi yang tersimpan (tanpa memproses ulang audio),
  tetapi tidak menyimpan apa pun ke database. Hasil disimpan sebagai berkas di `evals/hasil-set-uji/` (tidak di-commit).
- **Pembanding:** summary yang tersimpan (dibuat versi instruksi lama) dan summary baru (versi instruksi sekarang)
  dinilai dengan pemeriksa yang sama, dalam satu kali jalan.
- **Skor rubrik per summary (0 sampai 100):** rata-rata empat kriteria bagian 9:
  - sesuai sumber: lulus bila pemeriksa AI tidak menemukan butir yang tidak didukung transkrip;
  - lengkap: lulus bila tidak ada topik atau tindak lanjut dari ekstraksi yang hilang (pemeriksa AI ditambah
    hitungan pasti `coverageGaps`);
  - mudah dipahami: skor pemeriksa AI 1 sampai 5, dihitung sebagai nilai/5;
  - ringkas: lulus bila lapis inti maksimal 5 kalimat.
- **Nilai manusia:** penilaian Berguna/Kurang yang sudah ada di aplikasi ikut dicantumkan per rekaman sebagai pegangan.
  Pemilik proyek atau tim diminta menilai summary di set uji lewat tombol itu.
- **Syarat selesai Fase 4** ("skor rubrik rata-rata naik dibanding Fase 1") dibaca sebagai: rata-rata skor summary
  baru lebih tinggi dari rata-rata skor summary tersimpan pada set uji yang sama.
- Langkah summary + pemeriksaan mutu + tulis ulang dipindah ke `src/lib/pipeline/summarize.ts` dan dipakai bersama oleh
  alur pemrosesan dan skrip set uji. Pemakaian AI tetap dicatat segera setelah tiap panggilan.

**Status 23 November 2026:** skrip, skor rubrik, dan adaptor REST selesai di branch `fase-1`. Jalan pertama
(token REST sudah diisi pemilik proyek), 6 rekaman, instruksi `2026-11-23.1`:

| Hasil | Summary tersimpan | Summary baru |
|---|---|---|
| Rata-rata skor | 90,8 | 90 |
| Rekaman dengan skor 100 | 5 dari 6 | 5 dari 6 |
| "MK 1" (15 menit, terpanjang; dinilai "Berguna") | 45 | 40 |

Catatan dari jalan pertama:
- **Rubrik jenuh pada rekaman pendek.** Hanya rekaman terpanjang yang membedakan. Set uji perlu rekaman yang lebih
  panjang dan beragam.
- **Hasil satu kali jalan berubah-ubah.** Rekaman yang sama mendapat 70 lalu 100 pada dua jalan berbeda. Perbandingan
  perlu beberapa kali jalan yang dirata-rata sebelum dipakai memutuskan perubahan instruksi.
- **Syarat selesai Fase 4 belum terpenuhi:** skor belum naik.

Lanjutan 23 November 2026:
- Skrip mendapat `--ulang N` (rata-rata beberapa kali jalan, dengan rentang), `--judul`, rincian masalah per butir,
  dan jumlah jalan yang gagal. Skrip berhenti sendiri bila jatah Workers AI habis.
- "MK 1" tiga kali jalan: skor tersimpan 45–70, skor baru 40–70. Satu dari tiga summary baru gagal karena model
  menambah teks sesudah JSON yang lengkap. `extractJson` kini mengambil nilai JSON lengkap yang pertama.
- Pola masalah yang ditemukan pemeriksa:
  - generalisasi dari satu contoh ("beberapa orang mencoba berkali-kali");
  - sebab-akibat atau penilaian yang tidak diucapkan;
  - kata salah dengar yang disalin mentah ("developtive email");
  - nama dan program yang dibahas sebagai contoh hilang.

  Aturan untuk keempatnya ditambahkan ke instruksi (`2026-11-23.2`), tetapi **belum teruji**.
- **Jatah gratis harian Workers AI (10.000 neuron) habis** di tengah set uji tiga kali jalan. Jatah ini dipakai
  bersama oleh aplikasi produksi, jadi rekaman baru gagal di tahap summary sampai jatah direset (00.00 UTC). Satu
  set uji tiga kali jalan butuh sekitar 90 panggilan AI, lebih dari jatah gratis. Ini butir "aktifkan paket Workers
  Paid" di Fase 4 dan menunggu keputusan pemilik proyek.

Lanjutan 24 November 2026 (token REST di akun yang benar, dua kali jalan per rekaman, instruksi `2026-11-23.2`,
48 panggilan, 4.615 neuron):
- Rata-rata summary tersimpan 90,8, summary baru 85. Empat rekaman tetap 100. Turunnya rata-rata berasal dari dua
  jalan yang pemeriksaannya gagal ("MK 1" dan "Musyawarah").
- Kegagalan itu terjadi karena pemeriksa mutu kadang tidak mengisi `butir` atau `alasan`. Hal yang sama terjadi di
  produksi: langkah summary diulang dari awal. Skema pemeriksaan kini menerima kolom kosong, dan pemeriksaan yang gagal
  di set uji tidak lagi menghentikan rekaman itu.
- **Batas set uji:** summary disusun ulang dari ekstraksi tersimpan. Kesalahan "MK 1" (generalisasi dari satu contoh)
  sudah ada di ekstraksi lama, jadi aturan baru untuk tahap ekstraksi tidak teruji dengan cara ini. Mengujinya butuh
  ekstraksi ulang (biaya beberapa kali lipat). Ini sebaiknya dilakukan saat membandingkan model frontier yang akan
  menggantikan gemma.
- Pemilik proyek berencana mengganti model AI sementara ini dengan model frontier. Penyetelan instruksi khusus untuk
  gemma dihentikan; set uji dipakai untuk membandingkan model nanti.

**Status 24 November 2026:** set uji, kebijakan data Deepgram (`mip_opt_out`), perapian temuan LOW, pemeriksa mutu
yang lebih tahan, dan instruksi `2026-11-23.2` lulus release-gate (GO dengan catatan; 1 MEDIUM sudah diperbaiki),
di-merge ke `main`, dan live di produksi (commit `58727ef`). Temuan LOW yang tersisa tercatat di
`docs/RELEASE_REPORT.md`.

## 25. Fase 5: pemakaian di HP

Disepakati dengan pemilik proyek lewat tanya jawab, 24 November 2026.

- **Perangkat:** tim memakai Android dan iPhone, jadi keduanya diuji setara (Chrome Android dan Safari iOS).
- **Aplikasi native:** belum ada keluhan merekam di HP, jadi keputusan aplikasi native (bagian 18 butir 6) ditunda
  sampai ada keluhan nyata. Fase 5 fokus pada PWA dan tampilan.
- **Prioritas** (keempatnya dipilih), dikerjakan berurutan:
  1. **Bisa dipasang ke layar utama:** manifest aplikasi, ikon (termasuk ikon Apple), warna tema, layar pembuka, dan
     terbuka tanpa bilah browser. Petunjuk "Tambahkan ke layar utama" untuk iPhone, yang tidak punya tombol pasang
     otomatis.
  2. **Tampilan layar kecil:** halaman rekaman, brain, peta konsep, mind map, pemutar, dan Pengaturan nyaman dibaca
     dan diketuk di lebar 360–430 px. Target ketuk minimal 44 px, tanpa gulir menyamping.
  3. **Merekam lebih andal:** perilaku saat layar terkunci, pindah aplikasi, atau panggilan masuk diuji di kedua
     platform. Pesan yang jelas bila browser menghentikan perekaman, dan bagian yang sudah terekam tetap aman (penyangga
     di perangkat sudah ada sejak Fase 1).
  4. **Membaca tanpa internet:** summary dan transkrip yang pernah dibuka tetap bisa dibaca saat sinyal hilang, lewat
     service worker. Karena isinya pribadi, simpanan di perangkat dihapus saat keluar akun dan tidak dibagi antar-akun
     di perangkat yang sama. Perekaman dan fitur AI tetap butuh internet.

**Selesai jika:** aplikasi bisa dipasang di Android dan iPhone, halaman utama lolos pemeriksaan di lebar 375 px tanpa
gulir menyamping, perilaku merekam saat layar terkunci tercatat untuk kedua platform, dan summary yang pernah dibuka
terbaca dalam mode pesawat.

**Status 24 November 2026:** bagian 1 (bisa dipasang ke layar utama) selesai di branch `fase-1`:
- `src/app/manifest.ts`: nama, `start_url` `/beranda`, tampilan `standalone`, warna nila, pintasan Rekam dan Upload.
- Ikon 192/512, ikon maskable untuk Android, dan `apple-icon.png` dibuat dari tanda logo oleh
  `scripts/make-icons.mjs`. `appleWebApp` diisi di layout.
- Bagian "Aplikasi di HP" di Pengaturan:
  - tombol "Pasang aplikasi" di Chrome/Edge (event `beforeinstallprompt` ditangkap di layout akar);
  - petunjuk menu Bagikan di iPhone/iPad;
  - keterangan bila sudah terpasang.

Diuji di browser dengan event pasang tiruan. Pemasangan sungguhan di HP Android dan iPhone belum dicoba dan menunggu
pemilik proyek.

Bagian 2 (tampilan layar kecil) selesai di branch `fase-1`:
- **Audit otomatis di lebar 360 dan 375 px** (Beranda, Rekam, Upload, rekaman, dua brain, Pengaturan): tidak ada gulir
  menyamping.
- **Target ketuk di bawah 44 px** (cap waktu, koreksi transkrip, daftar konsep, kecepatan putar, tombol header, dan
  lain-lain) diperbesar dengan utilitas `tap` di `globals.css`. Utilitas ini menambah area ketuk tak terlihat hanya di
  layar sentuh (`pointer: coarse`), jadi tampilan tidak berubah.
- **Tombol 32–36 px dan pilihan peran** dibuat 44 px di bawah lebar `sm`.
- **Kotak centang brain** memakai label setinggi 44 px. **Penggeser pemutar** memakai kotak input 44 px.
- Hasil audit ulang dalam mode sentuh: tidak ada target ketuk yang tersisa di bawah 40 px.

Bagian 3 (merekam lebih andal), sisi kode, selesai di branch `fase-1`:
- **Mikrofon berakhir** (track `ended`, mis. diambil panggilan masuk atau izinnya dicabut), galat MediaRecorder, atau
  perekam satu aliran yang berhenti sendiri: perekaman dihentikan dengan rapi. Bagian yang sudah terekam diunggah dan
  diproses, lalu halaman rekaman menampilkan pemberitahuan "berhenti lebih awal" (`?terhenti=1`).
- **Perekam tidak dimulai ulang otomatis**, karena dalam tata letak satu aliran potongan harus berasal dari satu
  berkas.
- **Mikrofon dibisukan sistem** (`mute`): peringatan selama bisu. Sesudah `unmute`, catatan lama jedanya bila
  minimal 3 detik.
- **Halaman tersembunyi minimal 3 detik** (layar terkunci, pindah aplikasi): catatan bahwa bagian itu mungkin kosong.
  AudioContext meteran suara dilanjutkan saat halaman terlihat lagi.
- **Saat halaman Rekam ditinggalkan**, pembersihan tidak dianggap gangguan. Potongan tetap di perangkat untuk diunggah
  ulang seperti sebelumnya.
- Diuji di browser dengan mikrofon dan server tiruan: `mute`, `unmute` setelah 4 detik, dan `ended`. Tidak ada data
  ke server sungguhan.

**Daftar uji di HP** untuk pemilik proyek, di Chrome Android dan Safari iPhone, juga dari aplikasi yang sudah
dipasang. Catat hasilnya per platform di bagian 21:
1. Rekam 1 menit dengan layar tetap menyala (pembanding).
2. Kunci layar 30 detik lalu buka lagi: apakah rekaman berlanjut, muncul catatan jeda, atau bagian itu kosong?
3. Pindah ke aplikasi lain 30 detik lalu kembali.
4. Terima atau lakukan panggilan telepon selama merekam: apakah berhenti lebih awal dan muncul pemberitahuan di halaman
   rekaman?
5. Matikan Wi-Fi dan data 30 detik selama merekam: apakah potongan terunggah setelah sinyal kembali?

Bagian 1–3 lulus release-gate (GO dengan catatan; 1 HIGH perekam sudah diperbaiki dan diuji ulang), di-merge ke
`main`, dan live di produksi 24 November 2026 (commit `90039da`) untuk diuji pemilik proyek di HP.

**Ditemukan pemilik proyek saat uji di HP (24 November 2026):** tombol "Pasang aplikasi" tidak muncul.
- Penyebab: vinext men-stream metadata (`<link rel="manifest">`, ikon Apple, `<title>`) ke `<body>`, padahal Chrome
  hanya membaca manifest dari `<head>`. Chrome melaporkan `no-manifest`, jadi aplikasi tidak dianggap bisa dipasang.
- Perbaikan: tag manifest dan tag PWA ditulis langsung di `<head>` layout akar. Dicek dengan
  `Page.getInstallabilityErrors` di Chrome: tanpa galat. Tes `e2e/pwa.spec.ts` menjaganya.
- Petunjuk khusus Android (menu ⋮ → "Instal aplikasi") tampil bila Chrome belum menawarkan tombol pasang.

**Rancangan teknis bagian 4 (membaca tanpa internet)**, ditulis 27 November 2026 sebelum dikerjakan:
- **Service worker** `public/sw.js`, cakupan seluruh aplikasi, didaftarkan dari kerangka halaman login
  (`(app)/layout.tsx`).
- **Halaman yang disimpan:** hanya halaman rekaman (`/rekaman/<id>`, tanpa subhalaman) dan Beranda (`/beranda`, supaya
  aplikasi yang dipasang tetap terbuka saat offline).
  - Simpanan diambil dari respons yang memang dibuka pengguna, tanpa permintaan tambahan ke server. Dengan begitu
    tidak ada biaya CPU Worker tambahan.
  - Halaman lain, API, link berbagi publik, dan halaman masuk tidak pernah disimpan.
- **Pemisahan per akun:**
  - Respons halaman ditahan sebentar di memori service worker. Halaman itu sendiri, setelah tampil, mengirim kunci
    akunnya (SHA-256 dari id pengguna, yang dikirim server ke halaman).
  - Baru setelah itu respons disimpan ke cache khusus akun tersebut (`baca-<kunci>`).
  - Akibatnya, halaman tidak pernah tersimpan di cache akun yang salah, walau akun berganti tanpa keluar.
  - Saat akun lain melapor, simpanan akun sebelumnya dihapus. Jadi di satu perangkat hanya ada simpanan satu akun.
- **Keluar akun:** tombol Keluar menghapus semua cache `baca-*` dan kunci akun sebelum sesi diakhiri.
- **Batas:** 30 halaman terakhir per akun; yang paling lama dibuang.
- **Saat offline:**
  - navigasi ke halaman yang pernah dibuka mendapat salinan terakhirnya;
  - halaman yang belum pernah dibuka mendapat halaman offline sederhana dari service worker;
  - berkas JS/CSS hasil build (`/assets/`) disimpan terpisah (cache statis, bukan data pribadi) supaya salinan halaman
    tetap interaktif;
  - selama offline, klik tautan internal menjadi navigasi penuh, supaya dilayani service worker, bukan lewat
    permintaan data React yang pasti gagal;
  - bilah "Kamu sedang offline" tampil di kerangka halaman.
- **Tidak berubah:** perekaman, upload, audio, dan semua fitur AI tetap butuh internet. Transkrip tersimpan bersama
  halaman rekamannya (bagian Transkrip memakai `<details>`, jadi tetap bisa dibuka tanpa JavaScript).
- **Tes:**
  - unit untuk aturan halaman yang boleh disimpan;
  - e2e untuk halaman offline tanpa login;
  - pemeriksaan isi cache di browser. Uji mode pesawat di HP oleh pemilik.

**Status 27 November 2026:** bagian 4 selesai di `fase-1`, belum di produksi.
- **Ada satu tambahan dari rancangan.** Halaman yang dibuka lewat navigasi di dalam aplikasi (klik tautan) tidak lewat
  service worker sebagai dokumen.
  - HTML-nya diambil sekali di latar belakang, paling sering sekali per 5 menit per halaman.
  - Biayanya satu permintaan halaman tambahan, tanpa AI.
  - Penanda akun (`data-akun-baca`) diperiksa sebelum halaman disimpan.
- **Berkas:**
  - `public/sw.js`;
  - `src/components/app/offline-reader.tsx` (pendaftaran, laporan halaman, bilah offline, dan klik offline menjadi
    navigasi penuh);
  - `src/lib/pwa/offline.ts` (kunci akun, dan pembersihan saat Keluar).
- **Tes:**
  - `src/lib/pwa/sw.test.ts`: aturan halaman, respons, dan penanda akun;
  - `e2e/offline.spec.ts`: halaman offline tanpa login.
- **Diperiksa di browser:**
  - Beranda dan halaman rekaman masuk cache akun, baik dibuka langsung maupun lewat klik;
  - salinannya lengkap: summary, transkrip, dan penanda akun;
  - bilah offline tampil.
- **Belum diuji:** mode pesawat di HP, oleh pemilik.

## 26. Rekaman panjang, jeda, dan pilih brain saat merekam

Disepakati dengan pemilik proyek lewat tanya jawab, 24 November 2026.

### Perbaikan rekaman panjang yang macet

**Penyebab** (dari log instance Workflow):
- Di paket gratis, satu pemanggilan Worker hanya boleh membuat 50 permintaan keluar. Koneksi Neon dan Deepgram
  dihitung; Workers AI dan R2 punya batas terpisah.
- Rekaman 53 menit (6 bagian) sudah membuat sekitar 40 permintaan. Saat langkah summary diulang karena satu panggilan
  AI gagal, batas terlampaui.
- Langkah "tandai gagal" juga tidak bisa menghubungi database, jadi status tertinggal di "menyusun ringkasan".

**Keputusan:** diperbaiki di kode, tetap di paket gratis.
1. **Alur pemrosesan berantai.** Setiap instance Workflow hanya mengerjakan satu unit kecil, lalu memulai instance
   lanjutan. Unitnya:
   - transkripsi dan potong bagian;
   - beberapa bagian ekstraksi;
   - summary;
   - bagian khusus;
   - ringkasan pembicara;
   - penyelesaian.

   Instance baru selalu berjalan dalam pemanggilan baru dengan jatah 50 permintaan yang segar. `step.sleep` tidak
   dipakai: log rekaman yang macet menunjukkan percobaan ulang dengan jeda 15 dan 30 detik tetap berada di pemanggilan
   yang sama. Setiap instance memeriksa dulu apa yang sudah selesai di database dan melewatinya.
2. Koneksi database per langkah dikurangi: penyimpanan ekstraksi, catatan pemakaian, dan progres digabung dalam satu
   transaksi.
3. Rekaman yang statusnya tidak berubah lebih dari 45 menit dianggap macet. Pemilik melihat tombol "Proses ulang".
   Ambangnya lebih lama dari langkah terpanjang yang tidak memperbarui rekaman (transkripsi satu berkas, 30 menit per
   percobaan), supaya rekaman yang masih diproses tidak diproses dua kali. Semula 30 menit; dinaikkan setelah
   release-gate 24 November 2026.
5. Id instance lanjutan pasti per hop: `<id instance pertama>-h<hop>`. Langkah "lanjutkan" yang diulang memakai lagi
   instance yang sudah dibuat, tidak membuat rantai kedua. Rantai baru dari "Proses ulang" punya instance pertama lain.
6. Transkripsi per potongan menyimpan segmen, catatan pemakaian, dan progres dalam satu transaksi. Versi Collective
   Brain dimulai paling banyak 5 per instance, dan sisanya dikerjakan di instance lanjutan.
4. Proses ulang memakai transkrip yang sudah tersimpan bila ada, jadi Deepgram tidak dibayar dua kali, dan hanya
   menyusun ulang tahap yang belum selesai.

### Jeda saat merekam

- Tombol **Jeda** dan **Lanjutkan** di halaman Rekam: perekaman berhenti sementara lalu dilanjutkan ke rekaman yang
  sama (`MediaRecorder.pause()`/`resume()`), dan hasilnya tetap satu rekaman utuh.
- Bagian selama jeda tidak terekam, dan jam berhenti selama jeda. Durasi rekaman adalah waktu yang benar-benar terekam.

### Pilih brain saat merekam dan upload

- Di halaman **Rekam** dan **Upload** ada kotak centang brain: Private Brain milik sendiri dan Collective Brain tempat
  pengguna menjadi editor atau pemilik. Boleh tidak memilih sama sekali, satu, atau beberapa. Main Brain selalu ikut
  (diubah oleh bagian 30: Main Brain kini bisa dilepas).
- Rekaman dimasukkan ke brain terpilih begitu dibuat, sama seperti mencentangnya di halaman rekaman. Versi
  Collective Brain disusun otomatis seperti biasa setelah pemrosesan selesai.

**Status 24 November 2026:**
- Perbaikan rekaman panjang selesai di branch `fase-1` (`src/lib/pipeline/chain.ts`, `workflow.ts`):
  - poin 1, 3, dan 4 dikerjakan; batas aman 100 instance per rekaman;
  - poin 2 belum perlu: dengan alur berantai, jatah 50 permintaan berlaku per instance, dan keadaan tahap dibaca
    dengan satu kueri (`loadPipelineState`).
- Diuji lokal: proses ulang rekaman yang macet langsung lanjut ke summary tanpa transkripsi dan ekstraksi ulang. Bila
  AI gagal, status berubah menjadi "gagal", tidak lagi tertinggal di "menyusun ringkasan".
- **Pemicu pada rekaman 53 menit:** jatah harian Workers AI akun aplikasi (10.000 neuron, paket gratis) sudah habis
  (galat 4006). Kini pesan gagalnya menyebut hal itu: "Jatah AI harian sudah habis…". Penyebab dari penyedia juga
  dicatat di log Workers.
- **Jeda** selesai: tombol Jeda/Lanjutkan, jam dan meteran berhenti; semua waktu (jam, batas 3 jam, posisi potongan,
  durasi) dihitung dari waktu terekam. Potongan berdiri sendiri (Jawa/Sunda) dijadwalkan ulang setelah jeda. Diuji di
  browser dengan suara buatan (bukan mikrofon); perlu dicoba di HP.
- **Pilih brain** selesai di Rekam dan Upload. Brain yang tidak boleh disunting atau sudah dihapus dilewati server,
  dan rekaman tetap dibuat. Diuji di browser dengan Private Brain sementara, lalu dihapus. Karena rekaman belum selesai
  saat dimasukkan, versi Collective Brain disusun di akhir pemrosesan (langkah `versi-brain`), hanya untuk brain yang
  belum pernah punya versi. Langkah ini belum diuji karena jatah AI habis.

## 27. Link berbagi publik (view only, berbatas waktu)

Disepakati dengan pemilik proyek lewat tanya jawab, 24 November 2026. Mirip berbagi artifact, tetapi link punya batas
waktu supaya data tidak menumpuk.

### Keputusan

| Hal | Keputusan |
|---|---|
| Isi | Summary (poin-poin dan bagian khusus jenis sesi) dan peta pikiran. Tanpa transkrip, audio, kutipan bukti, dan ringkasan per pembicara. |
| Pembuat | Pemilik rekaman membagikan summary dasar rekaman, atau versi Collective Brain yang memuatnya. Editor dan pemilik Collective Brain membagikan versi brain itu saja (aturan 7: tanpa konteks pribadi). |
| Isi tetap | Salinan saat link dibuat. Proses ulang atau koreksi tidak mengubah link; untuk isi terbaru, buat link baru. |
| Masa berlaku | Pilihan tetap: 1 jam, 6 jam, 24 jam, 3 hari, 7 hari, 30 hari. Tidak ada link tanpa batas. |
| Kontrol | Link bisa dicabut lebih awal. Satu rekaman boleh punya beberapa link aktif. Pembuat melihat berapa kali tiap link dibuka. |
| Pencabut | Pembuat link, pemilik rekaman, dan pemilik brain (untuk link versi brain). |
| Rekaman dihapus | Semua link rekaman itu ikut mati. Rekaman dikeluarkan dari Collective Brain: link versi brain itu ikut mati. |
| Nama pembicara | Saat membuat link ada pilihan "Samarkan nama pembicara". Nama diganti Pembicara 1, 2, … di salinan, termasuk di dalam teks summary dan peta pikiran. |

### Rancangan teknis

- **Tabel `share_links`**:
  - kolom: `id`, `recording_id` (hapus berantai), `brain_id` (null untuk summary dasar; hapus berantai), `created_by`,
    `token_hash`, `snapshot` (jsonb), `anonymized`, `expires_at`, `revoked_at`, `view_count`, `created_at`;
  - Row Level Security: baca dan cabut oleh pembuat, pemilik rekaman, dan pemilik brain. Membuat hanya bila pengguna
    boleh membagikan sumbernya (lihat "Pembuat"). Diberi `GRANT` ke `app_user` dan punya tes di `tests/db/`.
  - Batas 30 hari dihitung dari `now()` saat link dibuat, dan `created_at` harus waktu sekarang. Dengan begitu,
    pembuat link tidak bisa mengisi `created_at` di masa depan untuk memperpanjang masa berlaku (migrasi `0025`).
- **Token**:
  - 32 bita acak, ditulis base64url di URL `/bagikan/<token>`;
  - database hanya menyimpan hash SHA-256, jadi isi database yang bocor tidak bisa dipakai membuka link;
  - token hanya tampil sekali saat dibuat, dengan tombol salin (dan bagikan di HP). Diubah oleh bagian 31: token juga
    disimpan terenkripsi, jadi link bisa disalin lagi dari halaman link berbagi.
- **Membuka link**:
  - halaman publik tanpa login lewat fungsi database `open_share_link(hash)` (`security definer`);
  - fungsi itu mengembalikan salinan hanya bila belum kedaluwarsa dan belum dicabut, lalu menambah `view_count`;
  - halaman memakai `noindex`, `Referrer-Policy: no-referrer`, dan `Cache-Control: no-store`;
  - link yang kedaluwarsa, dicabut, atau tidak ada menampilkan pesan yang sama: "Link ini sudah tidak berlaku". Dengan
    begitu penerima tidak bisa menebak link mana yang pernah ada.
- **Salinan**:
  - dibangun di server dari data yang tervalidasi Zod: lapisan summary, bagian khusus, dan pohon mind map;
  - dibatasi ukurannya (mis. 200 KB);
  - penyamaran nama dilakukan saat salinan dibuat, jadi nama asli tidak pernah tersimpan di link.
- **Pembersihan otomatis**:
  - Cron Trigger Worker harian (tersedia di paket gratis) menghapus link yang kedaluwarsa atau dicabut lebih dari 1 hari;
  - `remove_recording_from_brain` ikut menghapus link versi brain itu.
- **Tampilan**:
  - di halaman rekaman, tombol "Bagikan" membuka panel berisi pilihan versi, masa berlaku, dan samarkan nama
    (diubah oleh bagian 28: panel menjadi modal);
  - panel itu juga menampilkan daftar link aktif dengan sisa waktu, jumlah dilihat, dan tombol cabut;
  - halaman publik berisi judul, tanggal, jenis sesi, summary, dan mind map (hanya baca), serta keterangan "Berlaku
    sampai …". Bahasa antarmukanya mengikuti browser penerima; isi summary tetap bahasa aslinya.
- **Batas pemakaian**: paling banyak 20 link aktif per rekaman. Membuka link tidak memanggil AI sama sekali, jadi tidak
  memakai jatah Workers AI.

**Status 24 November 2026:** dikerjakan di branch `fase-1`.
- **Database:**
  - migrasi `0024_share_links` sudah diterapkan ke Neon;
  - 7 tes hak akses ada di `tests/db/share-links.test.ts`.
- **Kode:**
  - logika di `src/lib/share/`;
  - API `/api/recordings/[id]/shares` (daftar, buat) dan `/api/shares/[id]` (cabut);
  - halaman publik `/bagikan/[token]`;
  - panel "Bagikan summary" di halaman rekaman;
  - Cron Trigger harian `17 3 * * *` di `cloudflare.config.ts` dan `src/worker.ts`.
- **Diuji di browser:** membuat link 1 jam dengan nama disamarkan, membuka tanpa login, tampilan HP, link salah, dan
  mencabut. Header `noindex`, `no-referrer`, dan `no-store` terpasang.
- **Catatan:**
  - Pada rekaman wawancara, kutipan pendek di "Tema dan kutipan" ikut, karena bagian dari summary jenis itu. Kutipan
    ikut disamarkan bila dipilih. Transkrip lengkap tetap tidak ikut. **Keputusan pemilik, 26 November 2026:** kutipan
    tetap ikut di link berbagi.
  - Pratinjau link di aplikasi chat (mis. WhatsApp) ikut terhitung sebagai "dibuka".
  - Server pengembangan lokal tidak bisa memicu Cron; fungsi pembersihannya diuji lewat tes database. Jadwalnya
    perlu dicek di dasbor Cloudflare setelah deploy.
  - Link buatan editor tetap berlaku bila editor itu dikeluarkan dari Collective Brain, sampai kedaluwarsa atau
    dicabut pemilik rekaman atau pemilik brain.

## 28. Tombol Bagikan dengan modal

Disepakati dengan pemilik proyek lewat tanya jawab, 25 November 2026. Mengganti blok "Bagikan summary" di halaman
rekaman (bagian 27, Tampilan). Isi link, hak akses, dan API tidak berubah.

### Keputusan

| Hal | Keputusan |
|---|---|
| Tombol utama | Tombol ikon dan tulisan "Bagikan" (bahasa Inggris "Share", mengikuti bahasa antarmuka) di header halaman rekaman, di sebelah lencana status. |
| Jalan pintas | Ikon share di judul bagian summary dan di judul peta konsep/mind map. |
| Yang dibuka | Ketiga tombol membuka modal yang sama. Isi link tetap summary dan mind map sekaligus. |
| Isi modal | Modal ringkas, hanya untuk membuat link: pilihan versi, masa berlaku, samarkan nama, dan tombol "Buat link". Link baru tampil dengan tombol salin dan bagikan. Daftar link ada di halaman link berbagi (bagian 31), bukan di modal. |
| Kapan tampil | Sama seperti blok lama: rekaman berstatus selesai, dan pengguna punya minimal satu versi yang boleh dibagikan. |

Semula modal juga memuat daftar link aktif. Diubah oleh bagian 31 (tanya jawab 25 November 2026).

### Rancangan teknis

- Isi `SharePanel` dipindah ke modal. Modal memakai elemen `<dialog>` bawaan browser (`showModal()`), tanpa paket baru:
  - fokus terkunci di dalam modal;
  - tombol Esc dan tombol tutup menutup modal;
  - fokus kembali ke tombol pembuka.
- Di HP, modal tampil selebar layar dari bawah (gaya bottom sheet) dan isinya bisa digulir.
- Satu komponen klien memegang keadaan modal. Tombol header dan kedua ikon jalan pintas memanggil pembuka yang sama,
  jadi modal tidak dirender tiga kali.
- Modal yang sama dipakai di halaman link berbagi (bagian 31). Setelah link dibuat, modal memberi tahu halaman
  pemanggilnya, supaya daftar di halaman itu diperbarui.
- Setelah modal ditutup, link bisa disalin lagi dari halaman link berbagi (bagian 31).

## 29. Summary dibuat lewat tombol

Disepakati dengan pemilik proyek lewat tanya jawab, 25 November 2026. Tujuannya menghemat jatah AI, dan memberi
kesempatan mengoreksi transkrip, nama pembicara, jenis sesi, dan brain sebelum summary disusun.

### Keputusan

| Hal | Keputusan |
|---|---|
| Titik henti | Transkripsi dan pemisahan pembicara berjalan otomatis. Ekstraksi, summary, bagian khusus, ringkasan pembicara, versi Collective Brain, dan saran koneksi berjalan setelah tombol "Buat summary" diklik. |
| Pengaturan | Pilihan "Buat summary otomatis" di halaman Pengaturan, bawaannya mati. Kalau dinyalakan, alurnya seperti sekarang. Berlaku untuk rekaman baru, baik rekam langsung maupun upload. |
| Versi Collective Brain | Ikut disusun otomatis setelah summary dasar selesai, seperti sekarang. Anggota brain melihat versinya setelah pemilik mengklik. |
| Letak tombol | Di halaman rekaman, di tempat summary nanti tampil, dengan keterangan bahwa transkrip bisa dikoreksi dulu. Juga tombol kecil di kartu rekaman di Beranda dan halaman brain. |
| Status | Status baru "Transkrip siap". Rekaman dengan status ini tidak dianggap macet. |
| Rekaman lama | Tidak berubah. Rekaman yang sudah punya summary tetap selesai. Rekaman lama yang gagal atau macet sebelum punya summary tetap langsung lanjut ke summary saat diproses ulang. |

### Rancangan teknis

- **Data**: perubahan bersifat menambah, jadi aman untuk kode yang sedang berjalan.
  - Status `recording_status` mendapat nilai baru `transcribed`. Nilai ini baru ditulis kode baru, jadi kode lama di
    produksi tidak pernah membacanya sebelum deploy.
  - Kolom baru `profiles.auto_summary boolean not null default false`. Profil dibaca dan diubah pemiliknya sendiri
    lewat aturan baris yang sudah ada, dan tesnya ditambah di `tests/db/`.
  - Kolom baru `recordings.summary_requested_at timestamptz`:
    - diisi saat rekaman dibuat bila `auto_summary` menyala;
    - diisi juga saat tombol diklik;
    - dibaca alur pemrosesan untuk menentukan apakah lanjut ke ekstraksi.
  - **Rekaman lama.** Kolom ditambahkan dengan `default now()`. Akibatnya:
    - semua rekaman yang sudah ada langsung terisi, jadi "Proses ulang" pada rekaman lama yang gagal atau macet
      sebelum punya summary tetap lanjut ke summary, seperti sekarang (mis. rekaman 53 menit);
    - rekaman yang dibuat kode lama di antara migrasi dan deploy juga terisi, sesuai perilaku kode lama yang selalu
      menyusun summary.

    Kode baru selalu mengisi kolom ini secara eksplisit (`null` bila `auto_summary` mati). Bawaan `now()` dihapus
    dengan migrasi kedua setelah deploy.
- **Alur pemrosesan** (`src/lib/pipeline/workflow.ts`):
  - setelah langkah `transkrip-selesai`, bila `summary_requested_at` kosong, status menjadi `transcribed` dan rantai
    berhenti tanpa memanggil AI lagi;
  - tombol memanggil `POST /api/recordings/[id]/summary`, yang mengisi `summary_requested_at`, mengubah status menjadi
    `queued`, lalu memulai rantai baru;
  - rantai baru melewati transkripsi karena transkrip sudah tersimpan (bagian 26 poin 4), jadi Deepgram tidak dibayar
    dua kali;
  - API hanya bisa dipanggil pemilik rekaman. Klik ganda tidak memulai dua rantai, karena hanya status `transcribed`
    (atau gagal di tahap summary) yang diterima.
- **Proses ulang**: rekaman yang macet atau gagal sebelum transkrip selesai tetap berhenti di `transcribed` bila
  summary belum diminta.
- **Tampilan**:
  - status-panel menampilkan "Transkrip siap" dan tombol "Buat summary";
  - panel pembicara, rekap suara, saran koneksi, dan tombol Bagikan baru tampil setelah summary ada, seperti sekarang;
  - halaman Pengaturan mendapat bagian "Summary" berisi sakelar "Buat summary otomatis".

**Status 27 November 2026:** selesai di `fase-1`; masuk produksi 28 November 2026.
- **Migrasi `0029` sudah dijalankan.** Isinya: status `transcribed`, `profiles.auto_summary`, dan
  `recordings.summary_requested_at` dengan bawaan `now()`. Bawaan `now()` dihapus dengan migrasi `0034`, yang dijalankan
  setelah deploy 28 November 2026.
- **Titik henti di alur pemrosesan** (`waitsForSummaryRequest` di `chain.ts`):
  - setelah transkripsi, rantai berhenti di "Transkrip siap";
  - rantai yang dimulai ulang ("Proses ulang") juga berhenti di sana bila summary belum diminta;
  - rekaman yang sudah punya summary tidak tertahan.
- **Tombol "Buat summary":**
  - di halaman rekaman, tombolnya ada di panel di tempat summary nanti tampil. Panel itu juga berisi pilihan
    **jenis sesi**, karena jenis sesi belum bisa diubah di tempat lain setelah rekaman dibuat. Jenis sesi yang
    dikoreksi disimpan bersamaan dengan klik tombol;
  - di kartu Beranda dan halaman brain, ada tombol kecil di luar tautan kartu, hanya untuk rekaman milik sendiri.
- **Kartu pembicara** pada status ini bertuliskan "Ringkasan pembicara disusun bersama summary."
- **Tes:**
  - tes unit titik henti;
  - tes database `tests/db/summary-request.test.ts`: pengaturan di profil, bawaan untuk kode lama, klik ganda, dan
    rekaman orang lain;
  - diperiksa di browser dengan rekaman uji sementara, yang sudah dihapus lagi.
- **Akibat setelah deploy:** pengaturan "Buat summary otomatis" bawaannya mati, termasuk untuk akun pemilik. Rekaman
  baru akan berhenti di "Transkrip siap" sampai tombolnya diklik.

## 30. Rekaman lepas dari Main Brain

Disepakati dengan pemilik proyek lewat tanya jawab, 25 November 2026. Sebelumnya rekaman selalu masuk Main Brain
(bagian 26, "Pilih brain saat merekam dan upload").

### Keputusan

| Hal | Keputusan |
|---|---|
| Cara memilih | Main Brain menjadi kotak centang biasa (bawaannya tercentang) di Rekam, Upload, dan bagian Brain di halaman rekaman. Bisa dilepas atau dimasukkan lagi kapan saja. Rekaman boleh tidak masuk brain mana pun. |
| Summary dasar | Bila rekaman tidak masuk Main Brain, summary disusun netral: tanpa konteks Main Brain, tanpa profil pengetahuan, dan tanpa preferensi summary (tingkat detail, fokus). Caranya sama dengan versi Collective Brain. |
| Kamus istilah | Kamus Main Brain tetap dipakai untuk transkripsi dan koreksi, karena hanya membantu ejaan. Koreksi transkrip tetap menambah kamus Main Brain. |
| Tampil | Tetap muncul di "Semua rekaman" di Beranda dan di pencarian pemiliknya. Tidak ikut summary tingkat Main Brain, peta gabungan Main Brain, dan saran koneksi Main Brain. |
| Diubah setelah summary ada | Summary lama tetap tampil, dengan keterangan bahwa konteksnya sudah berubah dan tombol "Susun ulang summary". Jatah AI hanya terpakai bila tombol diklik. |

### Rancangan teknis

- **Penyimpanan summary dasar.** Summary dasar tetap disimpan dengan `brain_id` Main Brain pemilik, sebagai kunci
  penyimpanan. Keanggotaan rekaman di Main Brain ditentukan oleh baris `brain_recordings`, bukan oleh baris summary.
  Dengan begitu kueri yang ada (`recordings/queries.ts`, `recap-store.ts`, dan summary Private Brain di
  `brain-store.ts`) tetap bekerja.
- **Membuat rekaman** (`src/app/api/recordings/route.ts`): Main Brain hanya dimasukkan bila dipilih. Bawaan di
  formulir tercentang, dan klien lama yang tidak mengirim pilihan tetap mendapat Main Brain.
- **Melepas dan memasukkan lagi**: memakai jalur yang sama dengan brain lain. Konsep dan relasi rekaman di Main Brain
  ikut dihapus atau disusun lagi (tahap 5), dan summary tingkat Main Brain diperbarui. Aturan baris
  `brain_recordings_remove` sudah mengizinkan pemilik rekaman mengeluarkan rekamannya. Pemeriksaan `type = 'main'` di
  `recording-brains.tsx`, `session-fields.tsx`, dan `brain-recording.ts` dilepas.
- **Summary netral**: tahap summary memilih konteks dari keanggotaan Main Brain saat summary disusun. Tanda konteks
  yang dipakai (pribadi atau netral) disimpan bersama summary, supaya halaman rekaman tahu kapan menawarkan "Susun
  ulang summary".
- **Susun ulang**: memakai jalur tombol "Buat summary" (bagian 29). Hanya tahap summary dan sesudahnya yang dijalankan;
  ekstraksi yang tersimpan dipakai lagi.
- **Tes**:
  - tes database untuk rekaman tanpa baris Main Brain: pemilik tetap bisa membaca, dan rekaman tidak muncul di peta
    Main Brain;
  - tes unit bahwa prompt summary netral tidak memuat konteks dan preferensi pribadi.

**Status 27 November 2026:** selesai di `fase-1`; masuk produksi 28 November 2026.
- **Migrasi `0030`** (sudah dijalankan) mengganti fungsi `remove_recording_from_brain`. Untuk Main Brain:
  - hanya pemilik rekaman yang boleh mengeluarkan;
  - yang dihapus hanya keanggotaan dan keterkaitan konsep;
  - summary dasar, status penyusunannya, dan link berbagi summary dasar tetap ada.
- **Penyesuaian dari rancangan:** ringkasan Main Brain dan profil pengetahuannya **tidak dihapus** saat rekaman
  dikeluarkan.
  - Ringkasan itu otomatis ditandai perlu disusun ulang, karena daftar rekamannya berubah.
  - Profil pengetahuannya tetap dipakai sebagai konteks rekaman lain sampai ringkasan disusun ulang.
  - Alasannya, menghapus ringkasan seluruh Main Brain hanya karena satu rekaman dilepas terasa mengejutkan dan butuh
    jatah AI untuk menyusunnya lagi.
- **Summary netral:** `baseSummaryContext` di `summary-context.ts` memilih konteks pribadi atau netral, lalu tandanya
  disimpan di `summaries.quality.konteks`. Summary lama yang tidak punya tanda dianggap pribadi.
- **Susun ulang summary:**
  - lewat `POST /api/recordings/[id]/summary` dengan `{ ulang: true }`, hanya bila konteksnya tidak cocok lagi;
  - rantai `resummarize` menyusun summary dan bagian khusus dari ekstraksi tersimpan, lalu melewati ringkasan
    pembicara dan saran koneksi.
- **Kamus Main Brain** tetap dipakai transkripsi rekaman di luar Main Brain (`glossaryHints`).
- **`brain-recording.ts` tetap menolak Main Brain.** Fungsi itu hanya untuk versi summary per brain, dan Main Brain
  tidak punya versi sendiri; versinya adalah summary dasar.
- **Di halaman rekaman,** pilihan versi summary bertuliskan "Summary dasar", bukan "Main Brain", bila rekaman tidak
  masuk Main Brain.
- **Tes:** unit (`summary-context.test.ts`, `chain.test.ts`) dan database (`tests/db/main-brain-optional.test.ts`).
  Juga diperiksa di browser dengan rekaman uji sementara, yang sudah dihapus lagi.

**Perbaikan MEDIUM release-gate 29/30/F5.4 (30 November 2026, di `fase-1`).** Pemilik meminta lanjut tanpa ditanya;
perbaikan ini mengikuti saran laporan release-gate (`git show c296be9:docs/RELEASE_REPORT.md`):
- **Jeda "Susun ulang summary":** ditolak bila summary dasar disimpan kurang dari **10 menit** lalu (dibaca dari
  `summaries.created_at`, yang diperbarui setiap summary disimpan). Bolak-balik keanggotaan Main Brain jadi paling
  banyak satu susun ulang per 10 menit per rekaman. Tanpa kolom atau migrasi baru. API membalas 429 dengan pesan jeda.
- **Validasi Zod respons** sakelar "Buat summary otomatis" dan pesan galat tombol summary.
- **Service worker** (bagian 25, bagian 4): pengambilan HTML di latar belakang dilewati bila perangkat dalam mode hemat
  data (`saveData`), dan ditunda 3 detik supaya tidak bersaing dengan halaman yang sedang dibuka.
- MEDIUM 2 (rekaman `transcribed` sebelum deploy) selesai dengan sendirinya karena kode sudah di produksi.

## 31. Halaman link berbagi per rekaman

Disepakati dengan pemilik proyek lewat tanya jawab, 25 November 2026. Halaman ini memudahkan melihat dan membuat link
berbagi untuk satu rekaman. Modal Bagikan (bagian 28) menjadi ringkas, hanya untuk membuat link.

### Keputusan

| Hal | Keputusan |
|---|---|
| Halaman | Satu halaman per rekaman, terikat pada rekaman yang sedang dibuka. Link yang dibuat di halaman ini selalu untuk rekaman itu. |
| Pintu masuk | Tombol "Kelola Link" di header halaman rekaman, di sebelah tombol Bagikan. Modal Bagikan tidak punya tombol ke halaman ini. |
| Buat link | Tombol "Buat link" di halaman membuka modal Bagikan yang sama. Setelah link dibuat, daftar langsung diperbarui. |
| Isi daftar | Hanya link aktif. Link yang dicabut atau kedaluwarsa hilang dari daftar. |
| Salin lagi | Setiap link di daftar bisa disalin lagi (dan dibagikan di HP), seperti di Google Drive. Yang bisa menyalin adalah semua orang yang melihat link itu di daftar: pembuat link, pemilik rekaman, dan pemilik brain untuk link versi brain. Mereka sudah bisa membuat link yang setara, jadi aksesnya tidak bertambah. |
| Link lama | Link yang dibuat sebelum fitur ini hanya tersimpan sebagai hash, jadi tidak bisa disalin lagi. Link itu dicabut otomatis saat fitur ini rilis, dan penerimanya kehilangan akses. |
| Siapa yang membuka | Sama seperti tombol Bagikan: pemilik rekaman, serta editor dan pemilik Collective Brain yang memuat rekaman itu. Pengguna lain mendapat halaman tidak ditemukan. |

### Rancangan teknis

- **Alamat**: `/rekaman/[id]/link`. Halaman publik untuk penerima tetap `/bagikan/[token]`.
- **Tombol header**: ikon daftar dan tulisan "Kelola Link" (bahasa Inggris "Manage links"), dengan jumlah link aktif
  bila ada. Tampil dengan syarat
  yang sama seperti tombol Bagikan.
- **Isi halaman**:
  - judul rekaman dan tautan kembali ke halaman rekaman;
  - tombol "Buat link";
  - daftar link aktif. Setiap baris berisi versi, tanda nama disamarkan, pembuat bila bukan diri sendiri, berlaku
    sampai, sisa waktu, jumlah dibuka, serta tombol salin, bagikan (di HP), dan cabut;
  - pada layar kecil, setiap link tampil sebagai kartu.
- **Token yang bisa disalin lagi**:
  - kolom baru `share_links.token_ciphertext text` berisi token terenkripsi AES-GCM (Web Crypto) dengan IV acak per
    link. Id link dipakai sebagai data tambahan, supaya isi terenkripsi tidak bisa dipindah ke baris lain;
  - kunci 32 bita diambil dari rahasia Worker `SHARE_TOKEN_KEY`: di Cloudflare diisi pemilik lewat
    `npx wrangler secret put`, dan di `.env.local` diisi pemilik sendiri. Namanya ditambahkan ke `.env.example` tanpa
    nilai;
  - hash SHA-256 tetap dipakai untuk membuka link (`open_share_link`). Database yang bocor tanpa kunci Worker tetap
    tidak bisa dipakai membuka link;
  - token tidak ikut di respons daftar. Tombol "Salin" mengambilnya lewat `GET /api/shares/[id]`, yang dijaga aturan
    baris baca yang sudah ada. Token tidak pernah dicatat di log;
  - bila kunci diganti, link lama tetap bisa dibuka tetapi tidak bisa disalin lagi. Penggantian kunci di luar
    cakupan.
- **Migrasi** (database bersama dengan produksi, jadi dibagi dua):
  1. sebelum deploy: tambah kolom `token_ciphertext`. Kode lama tidak terpengaruh;
  2. setelah deploy kode baru: cabut link aktif yang `token_ciphertext`-nya kosong. Link yang dibuat kode lama di
     antara dua langkah ini ikut tercabut.
- **Tes**:
  - tes unit enkripsi dan dekripsi, termasuk isi terenkripsi yang dipindah ke id lain ditolak;
  - tes database bahwa `GET /api/shares/[id]` hanya mengembalikan token bagi yang boleh melihat link itu;
  - uji di browser: buat link dari halaman, salin ulang, cabut, dan tampilan HP.

**Status 26 November 2026 (bagian 28 dan 31):** di produksi sejak commit `3b261e4`.
- **Database:** migrasi `0026_share_token_ciphertext` (kolom `token_ciphertext` dan CHECK bentuknya) sudah diterapkan
  ke Neon. Migrasi kedua `0028_revoke_legacy_share_links` (mencabut link aktif tanpa `token_ciphertext`) dijalankan
  26 November 2026 setelah deploy, dan mencabut 2 link lama.
- **Kode:**
  - enkripsi di `src/lib/share/token-crypto.ts`, kunci dari `src/lib/share/key.ts` (`SHARE_TOKEN_KEY`, terdaftar di
    `cloudflare.config.ts` dan `.env.example`);
  - `GET /api/shares/[id]` mengembalikan token untuk disalin lagi;
  - modal di `src/components/recordings/share-dialog.tsx`; panel lama `share-panel.tsx` dihapus;
  - halaman `/rekaman/[id]/link` dengan `share-links-manager.tsx`. Datanya dibaca dengan satu kueri ringan
    (`getShareContext`), tanpa memuat transkrip.
- **Tes:**
  - lulus: `npm run check`, `npm run test:db` (103 tes, termasuk salin ulang, isi terenkripsi yang dipindah, dan
    tanpa kunci), dan Playwright akses tamu untuk halaman dan API baru;
  - diuji di browser saat login, 25 November 2026, pada satu rekaman milik pemilik, dengan dua link uji 1 jam yang
    dicabut lagi:
    - tombol Share dan Manage links di header, dengan jumlah link aktif;
    - ikon share di Inti dan peta;
    - modal tertutup dengan Esc dan klik latar, dan fokus kembali ke tombol;
    - membuat link dari halaman rekaman dan dari Kelola Link, dan daftar ikut diperbarui;
    - link yang disalin ulang membuka halaman publik, dan jumlah dibuka bertambah;
    - mencabut dengan konfirmasi;
    - tampilan HP 375 px.
  - Dua perbaikan dari uji itu:
    - halaman di belakang modal tidak lagi ikut tergulir (`globals.css`);
    - bila browser menolak clipboard, link ditampilkan di kotak pada baris itu untuk disalin manual, bukan pesan galat
      mentah dari browser.
  - Belum diuji: salin otomatis ke clipboard (panel browser bawaan menolak izin clipboard) dan lembar bagikan HP. Perlu
    dicoba di HP sungguhan.
- **Rilis (26 November 2026):**
  1. pemilik mengisi `SHARE_TOKEN_KEY` di Cloudflare dengan nilai yang sama dengan `.env.local`. Tanpa kunci,
     membuat link gagal dengan pesan "kunci server belum diatur";
  2. setelah deploy, migrasi `0028` mencabut link lama.

## 32. Navigasi, tombol halaman rekaman, pencarian, dan halaman daftar

Disepakati dengan pemilik proyek lewat tanya jawab, 25 November 2026.

| Hal | Keputusan |
|---|---|
| Tombol kembali | Di layar besar (PC): breadcrumb, mis. "Beranda › Judul rekaman › Kelola Link". Di layar kecil dan sedang: tombol chevron berbingkai "‹ Semua rekaman" dengan area sentuh 44 px dan spinner saat memuat. Satu komponen untuk halaman rekaman, Kelola Link, dan brain. |
| Tombol atas halaman rekaman | Status pindah ke baris keterangan di bawah judul. Di kanan: Kelola Link (kiri) lalu Bagikan (kanan, tombol utama). |
| Hapus rekaman | Pindah ke bagian "Zona berbahaya" di paling bawah halaman, seperti menghapus repositori di GitHub: pengguna mengetik ulang judul rekaman. Huruf besar/kecil dan spasi berlebih diabaikan. |
| Hapus brain | Sama: Zona berbahaya di bawah halaman brain, dengan mengetik ulang nama brain. |
| Pencarian | Cari judul saja, di daftar rekaman Beranda dan di daftar rekaman halaman brain (pencarian isi di brain tetap ada). Harus efisien: kueri di server dengan batas dan nomor halaman, jeda ketik sebelum mencari, dan indeks yang sesuai (mis. `pg_trgm` untuk `ilike`). |
| Halaman daftar | Nomor halaman (‹ Sebelumnya · Halaman 2 dari 5 · Berikutnya ›), posisi di alamat (`?halaman=`, `?q=`). 20 rekaman dan 10 brain per halaman. Berlaku untuk daftar rekaman dan brain di Beranda dan daftar rekaman di halaman brain. |
| Lazy-load | Di semua halaman utama (Beranda, rekaman, brain, Kelola Link): judul dan tombol tampil seketika; daftar, summary, transkrip, dan peta menyusul masing-masing dengan kerangka abu-abu (Suspense per bagian). |

**Sudah dikerjakan dari permintaan yang sama (25 November 2026):** indikator loading saat mengganti bahasa di
Pengaturan dan tombol ID/EN. Pilihan tujuan langsung tersorot dengan spinner dan teks "Mengganti bahasa ke …" sampai
halaman tampil dalam bahasa baru. Diuji di browser.

**Status 26 November 2026:** di produksi sejak commit `3b261e4` (release-gate GO dengan catatan).
- **Database:** migrasi `0027_recording_title_search` (ekstensi `pg_trgm` dan indeks GIN trigram pada judul rekaman)
  sudah diterapkan ke Neon.
- **Kode:**
  - `src/components/nav/back-nav.tsx` (breadcrumb dan chevron), `pager.tsx`, `search-box.tsx` (jeda ketik 350 ms,
    spinner selama mencari);
  - `src/components/app/danger-zone.tsx` dan `src/lib/confirm-name.ts`; tombol hapus lama dihapus;
  - `src/lib/paging.ts`: nomor halaman, kata pencarian, pola `ilike` yang aman untuk `%` dan `_`;
  - kueri berhalaman: `listRecordings`, `listBrainsPage`, `listBrainRecordings`; kueri ringan untuk bagian atas
    halaman rekaman (`getRecordingHeader`, `listChunks`);
  - Suspense per bagian dengan kerangka abu-abu (`src/components/ui/skeleton.tsx`) di Beranda, halaman rekaman (isi
    summary, pembicara, transkrip), halaman brain (summary, preferensi, kamus, daftar rekaman), dan Kelola Link.
- **Tes:** `npm run check`; `tests/db/paging.test.ts` (20 per halaman, cari judul tanpa beda huruf besar, `%` dan `_`
  dibaca apa adanya, orang luar tidak melihat apa pun, Main Brain lebih dulu).
- **Diuji di browser:** breadcrumb di PC dan chevron di HP, susunan tombol, Zona berbahaya (tombol hanya aktif bila nama
  cocok; tidak ada yang dihapus), cari judul di Beranda, dan semua bagian halaman rekaman serta brain tampil. Nomor
  halaman belum terlihat di browser karena akun pemilik baru punya 8 rekaman; perilakunya dibuktikan tes database.
- **Perbaikan release-gate 26 November 2026:**
  - `getBrain` tidak lagi memuat semua rekaman brain; judul sumber dan jumlah rekaman siap diambil
    `getBrainSummarySources` dalam satu kueri;
  - daftar berhalaman memakai `id` sebagai urutan kedua, supaya rekaman yang dibuat bersamaan tidak muncul dua kali
    atau terlewat.

## 33. Peta konsep dan mind map baru

Disepakati dengan pemilik proyek 26 November 2026 lewat tanya-jawab, berdasarkan riset di
`docs/riset-peta-pengetahuan.md`.

**Keluhan pemilik:**
- ketiga peta terasa kurang: mind map, peta konsep rekaman, dan peta konsep brain;
- gambar peta konsep tidak tampil di HP (di layar sempit hanya daftar kartu; mind map tampil);
- konsep pusat kurang tepat, dan konsep terlalu sedikit atau terlalu umum;
- hubungan kadang kurang nyambung dengan topik yang benar-benar dibahas di sesi.

### Keputusan

| Hal | Keputusan |
|---|---|
| Peta konsep rekaman: pengelompokan | Konsep dikelompokkan dalam **awan per topik** dari "Rincian per topik". Hubungan antartopik tetap boleh dan tetap digambar. |
| Peta konsep rekaman: jumlah konsep | **Tanpa batas tetap.** Jumlahnya mengikuti isi dan durasi rekaman; awan yang bisa dibuka-tutup menjaga peta tetap terbaca. |
| Keadaan awal | Awan yang berisi konsep pusat terbuka; awan lain tertutup dan menampilkan nama topik serta jumlah konsepnya. |
| Konsep pusat | Dipilih dengan **PageRank** atas graf hubungan, bukan jumlah hubungan saja. |
| Hubungan yang melenceng | Kode memeriksa bahwa kedua konsep benar-benar disebut di segmen sumber hubungan itu. Yang tidak lolos digambar **putus-putus** sebagai hubungan lemah dan bisa disembunyikan, bukan dibuang. |
| Ketebalan garis | Menunjukkan bobot hubungan: berapa segmen (di peta rekaman) atau rekaman (di peta brain) yang mendukungnya. |
| Peta di HP | Gambar peta yang sama seperti di laptop, bisa **digeser dan di-zoom** (cubit). Daftar kartu konsep tetap ada di bawahnya. |
| Peta konsep brain | Konsep dikelompokkan otomatis lewat **deteksi komunitas** (analisis graf, tanpa AI). Tiap kelompok diberi **warna dan bisa dilipat**, dan konsep penghubung antarkelompok ditandai. |
| Penyatuan konsep di brain | Embedding memakai **nama + definisi**, ditambah **sinyal tetangga**: dua konsep yang tersambung ke konsep-konsep yang sama lebih mungkin konsep yang sama. Aturan "bila ragu, anggap berbeda" tetap berlaku. |
| Mind map per jenis sesi | Diterapkan untuk ketiga jenis: **Rapat** = isu → usulan → alasan pro/kontra → keputusan (IBIS); **Interview** = tema → kode → kutipan; **Pembelajaran** = topik → konsep → contoh. Jenis Lainnya tetap seperti sekarang. |
| Ranting mind map | Tetap **kalimat utuh**. |
| Data IBIS, kode, dan contoh | Digabung ke panggilan AI bagian khusus yang sudah ada (bagian 23), jadi tidak ada panggilan AI baru per rekaman. Rekaman lama mendapat tombol untuk menyusun ulang bagian khususnya sekali. |
| Set uji | Ditambah **skor struktur Novak** otomatis: proposisi sah, tingkat hierarki, cabang, dan garis silang. |
| Contoh di instruksi AI (few-shot) | Diuji dengan set uji, dan dipakai hanya bila skornya naik. |

### Rancangan teknis

- **Bahan peta rekaman: hasil ekstraksi, bukan peta ringkas buatan AI.**
  - Ekstraksi per topik (tabel `extractions`) sudah memuat konsep, definisi, dan hubungan, masing-masing dengan nomor
    segmen sumber. Peta disusun kode dari semua ekstraksi rekaman itu, tanpa panggilan AI baru. Rekaman lama
    langsung mendapat peta baru.
  - Konsep dengan nama sama (tanpa beda huruf besar) di beberapa ekstraksi disatukan. Sumbernya digabung.
  - **Digabung dengan peta ringkas buatan AI (`layers.peta`)** (diubah 26 November 2026 setelah uji pada data nyata:
    ekstraksi hampir tidak memuat hubungan, mis. rekaman 53 menit dengan 24 konsep dan 0 hubungan). Konsep dan
    hubungan `layers.peta` tidak punya nomor segmen, jadi sumbernya dicari di transkrip:
    - konsep: segmen yang menyebut namanya;
    - hubungan: segmen yang menyebut kedua konsep (di segmen yang sama atau dua segmen berurutan).

    Hubungan tanpa segmen seperti itu ditandai lemah.
  - Tiap konsep masuk ke awan topik "Rincian per topik" yang nomor segmen sumbernya paling banyak beririsan dengan
    sumber konsep itu. Bila tidak ada irisan, konsep masuk topik yang rentang segmennya paling dekat (uji pada data
    nyata: aturan irisan saja membuat 15 dari 24 konsep jatuh ke "Lain-lain"). Awan "Lain-lain" hanya untuk konsep
    yang tidak ditemukan di transkrip sama sekali.
  - Batas per ekstraksi (12 konsep dan 15 hubungan per bagian) tetap berlaku sebagai batas ukuran keluaran AI. Karena
    ekstraksi dibuat per bagian rekaman, jumlah total konsep bertambah mengikuti durasi.
  - `layers.peta` buatan AI (paling banyak 10 konsep) tetap disimpan untuk link berbagi lama dan sebagai cadangan
    bila ekstraksi tidak ada.
- **Pemeriksaan sumber hubungan (tanpa AI):** nama konsep, atau setidaknya kata utamanya, dicari di teks segmen
  sumber hubungan (teks koreksi bila ada). Bila salah satu konsep tidak ditemukan, hubungan ditandai lemah.
  **Biaya CPU** (perbaikan release-gate 26 November 2026, temuan HIGH): peta disusun di setiap render halaman,
  sedangkan batas CPU Worker paket gratis 10 ms. Karena itu nama konsep dinormalkan sekali, daftar segmen yang
  menyebut tiap konsep dihitung sekali, dan sumber hubungan diambil dari irisan daftar itu, bukan memindai semua
  segmen per hubungan.
- **Analisis graf** (`src/lib/recordings/concept-graph.ts`, kode biasa yang dites unit):
  - PageRank untuk konsep pusat;
  - deteksi komunitas Louvain untuk peta brain;
  - *betweenness* untuk konsep penghubung;
  - bobot hubungan dari jumlah segmen atau rekaman.
- **Tampilan:**
  - satu komponen peta dengan awan yang bisa dibuka-tutup, dipakai di halaman rekaman, halaman brain, dan link
    berbagi;
  - geser dan zoom memakai gestur pointer (tanpa pustaka berat), dengan tombol "Atur ulang";
  - di HP, gambar tampil di atas daftar kartu konsep.
- **Peta brain:** penyatuan konsep (`mergeBrainConcepts`) memakai peta rekaman baru, yang konsepnya lebih banyak
  daripada `layers.peta`. Embedding dihitung untuk konsep yang belum dikenal saja, jadi biayanya bertambah sedikit
  saat pertama kali brain disusun ulang. Embedding konsep lama dihitung ulang dengan teks nama + definisi pada
  penyusunan ulang berikutnya.
- **Bagian khusus:** skema `khususSchema` mendapat kolom opsional baru:
  - Rapat: `isu` (pertanyaan, usulan beserta pengusul, alasan pro dan kontra, keputusan);
  - Interview: `kode` di tiap tema, dan kutipan dikelompokkan per kode;
  - Pembelajaran: `contoh` per konsep.

  Semua butir wajib bersumber nomor segmen. Bagian khusus lama tanpa kolom baru tetap terbaca, dan mind map memakai
  bentuk lama sampai bagian khususnya disusun ulang.
- **Link berbagi:** peta di link berbagi memakai peta baru. Aturan yang sudah ada tetap berlaku: tanpa transkrip,
  dan nama disamarkan bila dipilih.
- **Biaya AI:**
  - peta rekaman, analisis graf, dan pemeriksaan sumber: 0 neuron;
  - bagian khusus: keluaran sedikit lebih panjang di panggilan yang sudah ada;
  - set uji untuk few-shot: sekitar 2.300 neuron per jalan, satu atau dua kali jalan.
- **Tes:**
  - tes unit penyusunan peta dari ekstraksi, pembagian awan, PageRank, Louvain, pemeriksaan sumber, dan mind map
    per jenis sesi;
  - tes database bahwa peta rekaman hanya terbaca oleh yang boleh membaca rekaman itu (aturan yang sudah ada);
  - uji di browser di laptop dan di lebar HP (geser, zoom, buka-tutup awan).

### Urutan potongan

1. Peta konsep rekaman baru: awan per topik, tanpa batas tetap, PageRank, pemeriksaan sumber, ketebalan garis, dan
   geser/zoom di HP. Tanpa biaya AI.
2. Peta konsep brain: warna dan lipat per kelompok, konsep penghubung, dan penyatuan konsep yang lebih pintar.
3. Mind map per jenis sesi: kolom baru di bagian khusus dan tombol susun ulang untuk rekaman lama.
4. Set uji: skor struktur Novak, lalu uji contoh (few-shot) di instruksi AI.

**Status 26 November 2026:** dikerjakan lebih dulu daripada bagian 29 dan 30 (urutan disetujui pemilik).

**Potongan 1 selesai di branch `fase-1`, belum di produksi:**
- **Kode:**
  - penyusun peta `src/lib/recordings/recording-map.ts`: gabungan ekstraksi dan peta ringkas, awan per topik,
    pemeriksaan sumber, bobot, dan kunci netral `k0, k1, …` supaya nama tidak tersisa di link yang disamarkan;
  - PageRank di `src/lib/recordings/concept-graph.ts`;
  - tata letak awan di `src/lib/recordings/cloud-layout.ts`, memakai `layoutConcepts` di dalam tiap awan;
  - komponen `src/components/recordings/knowledge-map.tsx`;
  - kueri `listExtractions`;
  - salinan link berbagi kini memuat peta berawan (`snapshot.map`, opsional). Link lama tetap memakai peta ringkas.
- **Tampilan:**
  - awan berisi konsep pusat terbuka lebih dulu;
  - tombol perbesar, perkecil, "Pas layar", "Buka/Tutup semua awan", "Sembunyikan hubungan lemah", dan
    "Layar penuh";
  - di halaman, latar digeser dengan mouse dan diperbesar dengan Ctrl + gulir. Di layar penuh, sentuhan juga
    menggeser dan mencubit;
  - di HP, gambar peta tampil (sebelumnya disembunyikan) dan langsung fokus ke awan pusat;
  - daftar kartu konsep dikelompokkan per awan.
- **Uji pada data nyata** (12 rekaman, hanya angka yang dicetak):
  - jumlah konsep setara atau lebih banyak daripada peta lama; rekaman 53 menit: 28 konsep di 6 awan, dibanding 5
    konsep di peta lama;
  - penyusunan dan tata letak di bawah 40 ms;
  - **25 dari 28 hubungan tertandai lemah.** Penyebab utamanya (19 hubungan): nama konsep buatan AI tidak muncul apa
    adanya di transkrip. Secara keseluruhan, 28 dari 94 konsep tidak ditemukan di transkrip. Ini sejalan dengan
    keluhan "konsep terlalu umum" dan menjadi sasaran perbaikan instruksi AI di potongan 4.
- **Tes:**
  - unit: PageRank, sebutan konsep, penggabungan, awan, hubungan lemah, tata letak tanpa tumpuk, dan penyamaran
    peta di salinan link;
  - database: ekstraksi terbaca pemilik, tidak oleh orang luar.
- **Diuji di browser** (laptop dan lebar HP 375 px):
  - buka-tutup awan, buka semua awan, zoom, dan geser latar;
  - cubit dan geser di layar penuh;
  - sembunyikan hubungan lemah;
  - tidak ada gulir ke samping.
- **Catatan:** ekstraksi hampir tidak menghasilkan hubungan, sehingga sebagian besar hubungan di peta masih
  berasal dari peta ringkas.

**Potongan 2 selesai di branch `fase-1`, belum di produksi:**
- **Peta brain berawan:**
  - komponen yang sama dengan peta rekaman (`KnowledgeMap`, `kind="brain"`);
  - awan dibentuk dari deteksi komunitas Louvain (`louvain` di `src/lib/recordings/concept-graph.ts`) dan diberi
    nama konsep terpentingnya; kelompok berisi satu konsep masuk "Lain-lain";
  - tiap awan diberi warna (latar tipis dan garis tepi, terbaca di kedua mode), dan titik warna yang sama ada di
    daftar kartu;
  - konsep penghubung: tetangganya berada di dua kelompok atau lebih, diurutkan *betweenness* (Brandes), paling
    banyak 5. Ditandai bingkai kuning putus-putus dan lencana "Penghubung";
  - ketebalan garis menunjukkan jumlah rekaman yang mendukung hubungan;
  - batas tampil naik dari 15 menjadi 400 konsep, karena awan bisa ditutup;
  - kode: `src/lib/concepts/brain-map.ts` dan `getBrainGraph` di `src/lib/concepts/queries.ts`.
- **Penyatuan konsep:**
  - embedding sudah memakai nama + definisi sejak potongan kelima Fase 2 (`embeddingText`);
  - baru: **sinyal tetangga** (`decideWithNeighbors`). Pasangan dengan kemiripan 0,78–0,82 yang berbagi minimal 2
    tetangga ditanyakan ke AI. Sinyal ini tidak pernah menyatukan tanpa konfirmasi AI, sesuai aturan "bila ragu,
    anggap berbeda";
  - bahan penyatuan kini peta ringkas ditambah konsep dan hubungan dari ekstraksi tiap rekaman
    (`loadExtractionsOf`, satu kueri untuk semua rekaman). **Dibatasi (perbaikan release-gate 26 November 2026,
    temuan HIGH):** paling banyak 10 konsep ekstraksi per rekaman, yaitu yang paling banyak disebut (jumlah segmen
    sumber), ditambah hubungan antar-konsep yang terpilih. Tanpa batas, rekaman 3 jam memberi sekitar 430 konsep,
    dan panggilan embedding serta konfirmasi bisa melampaui batas 50 permintaan keluar per Worker.
- **Tes:**
  - unit: Louvain, betweenness, peta brain, dan sinyal tetangga;
  - database: ekstraksi beberapa rekaman dan peta brain (dua kelompok dan dua penghubung; orang luar tidak melihat
    apa pun).
- **Diuji di browser** (Main Brain pemilik, laptop dan lebar HP): 6 kelompok berwarna, buka semua awan, dan fokus
  awal di HP. Konsep gabungan Main Brain masih hasil penyusunan lama. Bahan baru dan sinyal tetangga baru berlaku
  setelah pemilik menekan "Susun ringkasan brain", yang belum dijalankan supaya jatah AI tidak terpakai.

**Potongan 3 selesai di branch `fase-1`, belum di produksi:**
- **Mind map menjadi pohon bertingkat** (`src/lib/recordings/mindmap.ts`, `src/components/recordings/mind-map.tsx`),
  dengan ranting tetap kalimat utuh dan lencana per jenis ranting (Usulan, Pro, Kontra, Keputusan, Kode, Contoh;
  kutipan bergaya kutip):
  - Rapat: isu → usulan (beserta pengusulnya) → pro dan kontra; keputusan di bawah isunya;
  - Interview: tema → kode → kutipan, lalu cabang "Perbedaan pendapat";
  - Pembelajaran: topik → konsep (dari awan peta konsep, beserta artinya) → contoh. Contoh yang konsepnya tidak
    tampil masuk ke topik dengan irisan sumber terbanyak;
  - cabang Tindak lanjut tetap ada; jenis Lainnya memakai bentuk dasar.
- **Bagian khusus:**
  - kolom opsional baru `isu` (rapat), `kode` di tiap tema (interview), dan `contoh` (pembelajaran), plus penanda
    `versi: 2`;
  - disusun di panggilan AI bagian khusus yang sudah ada; batas token keluaran dinaikkan (3.200 / 4.500 / 4.000);
  - **AI mengisi daftar datar, bukan pohon** (diubah 26 November 2026 setelah uji pertama dengan AI sungguhan:
    gemma menulis JSON rusak untuk struktur IBIS bersarang empat tingkat). Rapat memakai daftar `isu`, `usulan`
    (merujuk nomor isu), `alasan` (merujuk nomor usulan, pro atau kontra), dan `keputusan` (merujuk nomor isu).
    Interview memakai daftar `kode` yang merujuk nomor tema. Ranting ditulis sebagai teks dengan nomor sumber `[n]`.
    Kode menyusunnya kembali menjadi pohon sebelum disimpan, jadi bentuk yang disimpan dan ditampilkan tidak
    berubah;
  - semua butir wajib bersumber nomor segmen; butir tanpa sumber dibuang;
  - bila kutipan tema kosong, kutipan dari kodenya yang dipakai, supaya "Tema dan kutipan" tetap terisi;
  - `PROMPT_VERSION` naik ke 2026-11-26.1.
- **Rekaman lama:**
  - bagian khusus tanpa `versi` tetap terbaca dan mind map-nya memakai bentuk dasar;
  - pemilik melihat tombol "Perbarui mind map: …" sesuai jenis sesi. Rute `POST /api/recordings/[id]/format` kini
    juga menerima bagian khusus versi lama, dengan klaim atomik yang sama. Isi bagian khusus (mis. tabel tugas) ikut
    disusun ulang;
  - summary versi brain lama tidak punya tombol ini; versi brain yang disusun berikutnya otomatis memakai bentuk baru.
- **Tes:**
  - unit: ketiga bentuk mind map, bentuk dasar untuk bagian khusus lama, perapian kolom baru, dan penanda versi;
  - database: klaim dan simpan bagian khusus (versi lama boleh disusun ulang sekali, versi 2 ditolak).
- **Diuji di browser:** tombol muncul sesuai jenis sesi pada 4 rekaman (tidak muncul untuk jenis Lainnya) dan mind
  map lama tetap tampil.
- **Uji dengan AI sungguhan** (26 November 2026, atas izin pemilik, rekaman rapat 46 detik, 2 panggilan AI):
  - percobaan pertama gagal: gemma menulis JSON rusak untuk struktur IBIS bersarang. Halaman menampilkan pesan
    "Model menyusun bagian khusus dalam bentuk yang tidak dikenali. Coba lagi." dan klaim dilepas dengan benar;
  - setelah keluaran AI diubah menjadi daftar datar, percobaan kedua berhasil dalam sekitar 21 detik. Hasilnya 1 isu,
    4 usulan dengan pengusulnya, 2 alasan pro, dan cabang Tindak lanjut. Tabel pembagian tugas tetap ada, dan tombol
    hilang karena bagian khusus sudah versi 2;
  - tampil rapi di lebar laptop dan HP 375 px.
  - Interview dan pembelajaran belum diuji dengan AI sungguhan; keduanya memakai pola daftar datar yang sama.

**Potongan 4 selesai di branch `fase-1`, belum di produksi:**
- **Skor struktur Novak** (`src/lib/evals/novak.ts`), tanpa AI, untuk peta konsep summary:
  - proposisi sah ×1, tingkat hierarki dari konsep pusat (PageRank) ×5, cabang ×1, garis silang ×10;
  - ditambah **persentase konsep yang disebut di transkrip**, ukuran langsung keluhan "konsep terlalu umum".
- **Laporan set uji** memuat tabel struktur peta untuk summary tersimpan dan summary baru.
- **Opsi `npm run eval -- --contoh-peta`:** summary baru memakai contoh peta konsep (`PETA_FEW_SHOT` di
  `prompts.ts`). Produksi tidak memakainya.
- **Hasil set uji 26 November 2026** (6 rekaman, 1 kali jalan per varian, token set uji; 3.421 dan 2.238 neuron):

  | Varian | Rubrik summary baru | Skor Novak | Konsep | Tingkat | Garis silang | Konsep disebut di transkrip | Gagal |
  |---|---|---|---|---|---|---|---|
  | Summary tersimpan | 90,8 | 10,7 | 5,3 | 1,2 | 0,2 | 59,3% | – |
  | Tanpa contoh | 85,8 | 13,3 | 5,2 | 1,3 | 0,2 | 57% | 0 |
  | Dengan contoh | 100 (5 rekaman) | 14 | 4,8 | 0,8 | 0,6 | 49,8% | 1 |

- **Keputusan: contoh peta tidak dipakai di produksi**, sesuai aturan "dipakai hanya bila skor set uji naik":
  - persentase konsep yang disebut di transkrip turun (57% → 49,8%), dan peta lebih dangkal;
  - pada rekaman pembelajaran 15 menit, summary dengan contoh gagal karena model tidak menulis bagian `peta`.
    Rata-rata rubrik 100 tidak menghitung rekaman yang gagal itu;
  - kenaikan skor Novak kecil (13,3 → 14) dan hanya dari garis silang;
  - satu rapat pada jalan tanpa contoh turun 100 → 45 tanpa sebab yang jelas: variasi acak model yang sudah tercatat
    di bagian 24. Satu kali jalan belum cukup untuk keputusan yang halus, tetapi arah kedua ukuran utama sudah
    konsisten.
- Opsi `--contoh-peta` dan skor Novak disimpan untuk membandingkan model pengganti gemma nanti (keputusan terbuka
  bagian 18 nomor 7).

**Status bagian 33, 26 November 2026:** keempat potongan selesai dan **di produksi sejak commit `fea298b`**
(release-gate ulang: GO dengan catatan). Sisa: mind map interview dan pembelajaran belum diuji dengan AI sungguhan,
dan biaya CPU halaman rekaman panjang dipantau setelah rilis.

**Perbaikan release-gate pertama bagian 33 (NO-GO, 2 HIGH dan 4 MEDIUM), 26 November 2026, atas izin pemilik:**
- **HIGH — bahan penyatuan brain:** paling banyak 10 konsep ekstraksi per rekaman (`brainMaterial` di
  `src/lib/concepts/merge.ts`).
- **HIGH — biaya CPU peta rekaman** (`recording-map.ts`, `concept-graph.ts`):
  - nama konsep dinormalkan sekali;
  - indeks kata atas transkrip, jadi pencarian sebutan hanya memeriksa segmen yang memuat kata-katanya;
  - jalur cepat normalisasi untuk teks ASCII;
  - PageRank memakai array angka;
  - tata letak peta dihitung di browser saja, bukan di server saat render pertama.

  Hasil pengukuran rekaman 3 jam buatan (415 konsep, rata-rata setelah pemanasan): 295 ms menjadi 23 ms. Rekaman
  nyata 53 menit, panggilan pertama: 37 ms menjadi 28 ms, dengan hasil peta yang sama persis. Batas CPU paket gratis
  10 ms belum tercapai pada panggilan pertama untuk rekaman panjang; bila Cloudflare menolak permintaan karena batas
  CPU, langkah berikutnya adalah menyimpan hasil peta per versi summary.
- **MEDIUM — penyusunan ulang bagian khusus:** tanpa bahan mind map yang bersumber, tidak ada yang disimpan dan klaim
  dilepas (galat 422, tombol tetap ada). Isi lama yang kosong di hasil baru, mis. tabel tugas, dipertahankan
  (`hasMindMapMaterial`, `keepOldContent`).
  - **Jeda percobaan ulang** (temuan MEDIUM release-gate ulang, atas izin pemilik): setelah jalur 422, summary diberi
    penanda waktu `khususCoba`. Percobaan berikutnya untuk rekaman yang sama baru boleh 10 menit kemudian (galat 429
    dengan pesan jelas). Penanda dihapus saat penyusunan berhasil. Pemeriksaan jeda ada di klaim atomik yang sama,
    jadi permintaan serentak juga tidak bisa melewatinya. Tujuannya supaya penyusunan ulang yang berulang tidak
    menghabiskan jatah AI harian yang dipakai bersama produksi.
- **MEDIUM — lompat ke konsep di awan tertutup:** gulir dan fokus berjalan setelah awan terbuka.
- **MEDIUM — render per frame saat geser dan zoom:** isi peta (`MapContent`) dan daftar kartu (`ConceptCards`)
  ber-memo; hubungan per konsep dikelompokkan sekali.
- **MEDIUM — `relax` untuk awan besar:** 160 putaran untuk kelompok di atas 60 konsep (sebelumnya 500), dan hasil tata
  letak per awan disimpan sementara.
- **Uji:**
  - `npm run check` lulus 189 tes, dan test:db lulus 113 tes;
  - di browser (laptop dan lebar HP): geser latar, lompat ke awan tertutup (awan terbuka, kartu terpilih dan
    mendapat fokus), peta brain, dan fokus awal di HP.

## 34. Warna mode gelap yang lebih nyaman

Disepakati dengan pemilik proyek 26 November 2026 lewat tanya-jawab.

**Keluhan pemilik:** kartu dan panel menyatu dengan latar, dan nuansa biru tua di semua tempat terasa terlalu suram.

### Keputusan

| Hal | Keputusan |
|---|---|
| Arah | **Tetap nila, lebih halus.** Identitas biru nila dipertahankan, tetapi latar dibuat lebih netral (abu kebiruan, kejenuhan biru diturunkan), lapisan latar → kartu → panel terangkat dibuat jelas berbeda, dan aksen diredam. |
| Cakupan | Semua halaman aplikasi (Beranda, rekaman, brain, Pengaturan, modal, Kelola Link), peta konsep dan mind map, halaman link berbagi publik, serta halaman masuk dan halaman depan. |
| Cara memilih | Dibuat **halaman pratinjau berisi 3 pilihan palet**, dengan contoh halaman rekaman, kartu, tombol, lencana, dan peta. Pemilik memilih satu sebelum kode aplikasi diubah. |
| Mode terang | Tidak berubah. |

### Rancangan teknis

- **Warna hanya diubah lewat token** di `src/app/globals.css`. Kedua blok mode gelap (kelas `.dark` dan
  `prefers-color-scheme: dark` untuk "ikuti perangkat") saat ini berisi nilai yang sama dua kali. Keduanya disatukan
  supaya tidak bisa berbeda.
- **Tiga tingkat permukaan:** latar halaman, kartu, dan permukaan terangkat (modal, menu, panel aktif), masing-masing
  dengan selisih kecerahan yang jelas. Garis tepi kartu dibuat sedikit lebih terang daripada sekarang.
- **Kontras:** teks utama dan teks keterangan memenuhi WCAG AA (minimal 4,5:1 terhadap latar dan kartu); garis tepi
  dan ikon minimal 3:1. Tes unit baru menghitung rasio kontras pasangan token dari `globals.css`, supaya perubahan
  warna kelak tidak menurunkan keterbacaan.
- **Sisa warna yang ditulis langsung** di komponen (sekitar 20 tempat, mis. di `share-dialog.tsx`,
  `auth-shell.tsx`, `recorder.tsx`) diganti token supaya ikut berubah.
- **Peta konsep dan mind map:** warna simpul, garis, awan (bagian 33), sorotan, dan garis putus-putus memakai token
  khusus peta, supaya tetap terbaca di kedua mode.
- **Halaman pratinjau** adalah berkas HTML terpisah yang tidak ikut ke aplikasi. Setelah pemilik memilih, nilai
  palet terpilih dipindah ke token.
- **Uji di browser:** semua halaman di cakupan, dalam mode gelap manual dan "ikuti perangkat", di lebar laptop dan HP.
  Tidak boleh ada kedipan tema saat halaman dimuat.

**Status 28 November 2026:** selesai di `fase-1`. Pemilik memilih palet A "Batu nila" lewat gambar pratinjau.
- **Halaman pratinjau:** `docs/pratinjau/palet-gelap.html` (dibuka langsung di browser). Ada empat pilihan:
  "Sekarang" sebagai pembanding, A "Batu nila" (abu batu netral), B "Malam lembut" (paling hangat), dan C "Nila
  redup" (masih terasa biru). Rasio kontras dihitung langsung di halaman itu.
- **Sudah dikerjakan, tanpa mengubah tampilan mode terang:**
  - kedua blok mode gelap disatukan menjadi satu blok `@variant dark` di `globals.css`. Diperiksa di browser:
    kelas `dark` dan `tema-perangkat` mendapat nilai yang sama;
  - tes kontras `src/lib/theme/contrast.test.ts` untuk kedua mode. Batasnya: teks 4,5:1, tepi kolom isian dan garis
    awan 3:1. Tes tingkat permukaan (kartu dan permukaan terangkat lebih terang dari latarnya) dilewati dulu, dan
    diaktifkan saat palet pilihan dipasang;
  - token baru:
    - `--nila-latar-hover`: memperbaiki tombol merek yang tulisannya hilang saat disentuh di mode gelap;
    - `--destructive-latar`: memperbaiki tombol Berhenti di perekam yang tulisan putihnya tidak terbaca di mode
      gelap;
    - `--peta-1..8` untuk warna awan;
    - `--pembicara-1..8` untuk warna pembicara. Di mode gelap lama, Pembicara 1 hampir tak terlihat (1,2:1);
  - di mode terang, warna Pembicara 2 dan 3 digelapkan sedikit supaya mencapai 4,5:1;
  - modal Bagikan memakai permukaan terangkat (`popover`);
  - contoh peta di halaman depan memakai token, bukan putih tetap.
- **Palet A dipasang** (28 November 2026):
  - nilai palet dipindah ke blok `@variant dark`, termasuk `popover` yang lebih terang dari kartu;
  - tes tingkat permukaan aktif, dan semua 86 tes kontras lulus;
  - `theme-color` mode gelap kini `#111318`, dan halaman offline service worker ikut memakai warna baru.
- **Diperiksa di browser** dalam mode gelap: halaman masuk dan halaman depan, termasuk contoh peta.
- **Belum diperiksa di browser:** halaman yang butuh login, karena sesi di panel browser sudah keluar. Pemeriksaannya
  dilakukan pemilik, lihat `docs/CATATAN-PEMILIK.md`.

## 35. Mind map dan peta konsep yang bisa disunting (bagian akhir pengembangan)

Disepakati dengan pemilik proyek 26 November 2026 lewat tanya-jawab. **Dikerjakan paling akhir** karena fiturnya
besar, dan sesudah bagian 33, karena yang disunting adalah struktur peta baru (awan per topik dan mind map per jenis
sesi).

**Tujuan:** pengguna bisa merapikan mind map dan peta konsep hasil AI supaya lebih jelas, untuk dirinya sendiri dan
untuk orang yang menerima link berbagi.

### Keputusan

| Hal | Keputusan |
|---|---|
| Suntingan mind map | Ubah teks cabang dan ranting; tambah dan hapus cabang atau ranting; pindah ranting ke cabang lain, ubah urutan, atau jadikan ranting sebagai cabang; catatan, warna cabang, dan penanda (penting, selesai). |
| Suntingan peta konsep | Ubah nama dan definisi konsep; tambah dan hapus konsep serta hubungan (termasuk label dan arah panah); pindah konsep antar-awan atau membuat awan sendiri; posisi simpul hasil digeser tersimpan. |
| Cakupan | **Per rekaman saja.** Peta brain tetap disusun otomatis, tetapi memakai peta rekaman yang sudah disunting sebagai bahan. |
| Siapa yang menyunting | Satu versi suntingan per versi summary: pemilik rekaman menyunting versi Main Brain dan Private Brain miliknya; di Collective Brain, editor dan pemilik brain menyunting versi tim bersama. Viewer hanya membaca. |
| Cara menyunting | **Kanvas** di laptop (simpul digeser langsung) dan **mode daftar bertingkat** (outline) di HP. Keduanya mengubah data yang sama. |
| Menyimpan | Tersimpan otomatis; urungkan dan ulangi; tombol "Kembalikan ke versi AI"; riwayat **10 versi terakhir** yang bisa dibuka dan dipulihkan. |
| Menyunting bersamaan | **Dikunci:** hanya satu orang yang menyunting dalam satu waktu; yang lain membaca dan melihat siapa yang sedang menyunting. Kunci diperpanjang otomatis selama halaman terbuka, dan lepas setelah **2 menit tanpa aktivitas** atau saat tab ditutup. Pemilik brain bisa mengambil alih kunci. Tidak boleh ada *race condition*. |
| Summary disusun ulang | Suntingan **dipertahankan**. Muncul tanda "Ada versi AI baru" dengan pilihan melihat, membandingkan, atau mengganti. |
| Link berbagi | Penerima **selalu melihat versi suntingan**, dan link lama ikut menampilkan suntingan terbaru. Summary di link tetap salinan saat link dibuat. |
| Ranting buatan sendiri | Bisa dikaitkan ke menit rekaman, supaya bisa diputar. |
| Unduh | Mind map dan peta konsep bisa diunduh sebagai gambar PNG atau PDF. |
| Penanda | Pembaca dan penerima link melihat bahwa peta sudah disunting manusia, beserta waktu suntingan terakhir. |

### Rancangan teknis

- **Tabel `map_edits`**: satu baris per rekaman, versi summary (brain), dan jenis peta (`mindmap` atau `concept`).
  - Kolom: dokumen suntingan (JSON yang divalidasi Zod, dengan batas ukuran), `version` (bilangan yang naik tiap
    simpan), sidik bahan AI yang dipakai, penyunting dan waktu terakhir, serta kolom kunci (`locked_by`,
    `lock_expires_at`).
  - Row Level Security dan `GRANT` ke `app_user`: baca sama dengan summary versi itu; tulis hanya pemilik rekaman
    (versi Main/Private Brain) atau editor dan pemilik Collective Brain (versi tim). Tesnya mencakup viewer dan orang
    luar.
- **Tabel `map_edit_versions`**: salinan dokumen per sesi menyunting (bukan per ketukan). Saat versi ke-11 dicatat,
  yang paling lama dihapus dalam transaksi yang sama.
- **Kunci tanpa race condition:**
  - mengambil kunci dengan satu `UPDATE … WHERE locked_by IS NULL OR lock_expires_at < now() OR locked_by = saya
    RETURNING`, jadi hanya satu orang yang berhasil;
  - kunci diperpanjang tiap 30 detik selama halaman terbuka, dan berlaku 2 menit;
  - setiap simpan mensyaratkan kunci masih dipegang **dan** `version` sama dengan yang dibaca penyunting (*optimistic
    concurrency*). Bila tidak cocok, simpan ditolak dan penyunting diminta memuat versi terbaru, jadi suntingan tidak
    pernah menimpa diam-diam;
  - pengambilalihan oleh pemilik brain memindahkan kunci dan menaikkan `version`, sehingga simpan dari penyunting lama
    otomatis ditolak.
- **Model dokumen:**
  - mind map berupa pohon simpul: teks, catatan, warna, penanda, cap waktu (boleh kosong), asal (`ai` atau `user`),
    dan rujukan ke butir AI aslinya;
  - peta konsep berupa daftar awan, konsep (nama, definisi, awan, posisi), dan hubungan (dari, ke, label).
- **Simpan otomatis:** dikirim setelah jeda sekitar 1,5 detik; urungkan dan ulangi disimpan di browser selama
  menyunting.
- **Versi AI baru:** sidik bahan AI disimpan. Bila summary disusun ulang dan sidiknya berbeda, tanda "Ada versi AI
  baru" muncul, dengan tampilan berdampingan untuk membandingkan.
- **Link berbagi:** fungsi pembuka link (`open_share_link`) membaca suntingan terbaru dari `map_edits` selain salinan
  summary. Penyamaran nama, bila dipilih, juga diterapkan ke teks suntingan dengan aturan yang sama. Batasannya: nama
  yang diketik sendiri oleh penyunting dan tidak dikenal sebagai nama pembicara tidak bisa disamarkan otomatis, jadi
  modal Bagikan menampilkan peringatan.
- **Unduh:** PNG digambar di browser dari SVG peta; PDF lewat tampilan cetak browser. Tanpa pustaka berat dan tanpa
  biaya server.
- **Peta brain:** saat "Susun ringkasan brain", peta konsep rekaman yang disunting dipakai sebagai bahan penyatuan
  konsep, menggantikan peta otomatisnya.
- **Biaya AI:** tidak ada. Menyunting, menyimpan, dan mengunduh tidak memanggil AI.

### Urutan potongan

1. Tabel, RLS, kunci, dan simpan dengan pemeriksaan `version`, beserta tes database (termasuk dua penyunting
   berebut kunci dan simpan dengan versi kedaluwarsa).
2. Editor mind map: mode daftar (HP) dan kanvas (laptop), urungkan, simpan otomatis, kembalikan ke versi AI, riwayat.
3. Editor peta konsep: konsep, hubungan, awan, dan posisi tersimpan.
4. Link berbagi menampilkan suntingan terbaru, penanda "disunting", dan unduh PNG/PDF.
5. Tanda "Ada versi AI baru" dengan perbandingan, dan peta brain memakai suntingan rekaman.

**Status 27 November 2026:** potongan 1 selesai di `fase-1`, belum di produksi.
- **Migrasi `0031` sudah dijalankan.** Isinya enum `map_kind`, tabel `map_edits` dan `map_edit_versions` dengan RLS,
  dan `GRANT` ke `app_user`. Hanya menambah; kode lama tidak memakainya.
- **Dokumen** divalidasi `src/lib/maps/edit-doc.ts`:
  - batas 200 KB per dokumen, ditambah pemeriksaan ukuran di database;
  - mind map paling banyak 500 simpul dan kedalaman 6;
  - peta konsep paling banyak 400 konsep dan 1.500 hubungan;
  - warna dipilih dari palet token peta 1–8.
- **Penyimpanan** ada di `src/lib/maps/edit-store.ts`:
  - kunci diambil dengan baris yang dikunci `for update`, ditambah indeks unik untuk pembuatan baris bersamaan;
  - simpan mensyaratkan kunci dan `version`;
  - pengambilalihan oleh pemilik Collective Brain menaikkan `version`;
  - riwayat 10 salinan, satu per sesi menyunting.
- **Tes `tests/db/map-edits.test.ts`** mencakup:
  - dua penyunting berebut kunci;
  - simpan tanpa kunci, versi kedaluwarsa, dan dokumen tidak sah;
  - pengambilalihan;
  - hak viewer dan orang luar, serta batas 10 versi;
  - penghapusan berantai.

**Status 27 November 2026, potongan 2 (editor mind map):** selesai di `fase-1`, belum di produksi.
- **Penyesuaian dari rancangan, mohon dikonfirmasi pemilik.** Mind map memakai satu editor daftar bertingkat untuk HP
  dan laptop.
  - Di laptop, simpul bisa **diseret** ke simpul lain atau ke area "jadikan cabang". Inilah pengganti kanvas untuk
    mind map.
  - Kanvas dengan posisi bebas dikerjakan untuk **peta konsep** (potongan 3), karena posisi simpul hanya disimpan di
    sana.
- **Fitur editor:**
  - ubah teks pusat, cabang, dan ranting;
  - tambah ranting atau simpul di bawahnya, hapus (dengan konfirmasi bila punya ranting);
  - naik/turun urutan, naikkan tingkat (ranting menjadi cabang), dan jorokkan;
  - "Pindah ke" simpul mana pun;
  - warna 1–8 dari token peta, penanda Penting/Selesai, catatan, dan menit rekaman;
  - urungkan/ulangi (juga Ctrl+Z / Ctrl+Y);
  - simpan otomatis setelah 1,5 detik;
  - "Kembalikan ke versi AI";
  - riwayat 10 versi yang bisa dipulihkan.
- **Kunci:**
  - diperpanjang tiap 30 detik selama ada aktivitas;
  - dilepas saat "Selesai menyunting", setelah 2 menit tanpa aktivitas, atau saat tab ditutup (`sendBeacon`, yang
    sekaligus menyimpan perubahan terakhir);
  - bila dipegang orang lain, tampil "Sedang disunting {nama}", dengan tombol "Ambil alih" untuk pemilik Collective
    Brain.
- **Tampilan baca** memakai mind map suntingan bila ada, dengan keterangan "Disunting {nama}, {waktu}", warna cabang,
  penanda, dan catatan.
- **Berkas:**
  - `src/lib/maps/mindmap-doc.ts` (konversi dan operasi pohon, diuji);
  - `src/components/recordings/mind-map-editor.tsx`;
  - `src/app/api/recordings/[id]/peta/route.ts`.
- **Diperiksa di browser** dengan rekaman uji sementara, yang sudah dihapus lagi: menyunting, simpan otomatis,
  keterangan disunting, riwayat, dan kunci lepas setelah selesai.

**Status 27 November 2026, potongan 3 (editor peta konsep):** selesai di `fase-1`, belum di produksi.
- **Logika sesi dipisah ke `map-edit-session.tsx`** dan dipakai kedua editor. Isinya pembuka dengan kunci, simpan
  otomatis, perpanjang dan lepas kunci, urungkan, riwayat, dan "Kembalikan ke versi AI".
- **Mode Daftar** (HP dan laptop):
  - awan dengan judul yang bisa diubah, ditambah, dan dihapus bila sudah kosong;
  - konsep: nama, definisi, pindah awan, tambah, hapus beserta hubungannya;
  - hubungan: dari, label, ke, balik arah panah, tambah, hapus.
- **Mode Kanvas** (laptop, mulai lebar 768 px):
  - semua awan terbuka, dan konsep digeser langsung;
  - posisinya disimpan relatif terhadap pojok awan, dan awan melebar mengikuti simpul yang digeser
    (`cloud-layout.ts`);
  - "Tata letak otomatis" membuang semua posisi.
- **Tampilan baca:**
  - peta konsep suntingan menggantikan peta AI;
  - sumber, rank, dan bobot konsep asal AI diambil lagi dari peta AI (`docToRecordingMap`);
  - keterangan "Disunting …" tampil di atas peta.
- **Tes:** `src/lib/maps/concept-doc.test.ts` (konversi, operasi, dan posisi di tata letak).
- **Diperiksa di browser** dengan rekaman uji sementara, yang sudah dihapus lagi: kanvas, geser, mode daftar, simpan,
  keterangan disunting, dan kunci lepas.

**Status 27 November 2026, potongan 4 (link berbagi dan unduh):** selesai di `fase-1`, belum di produksi.
- **Migrasi `0032`** (sudah dijalankan) memperbarui `open_share_link`. Fungsi itu kini juga mengembalikan:
  - suntingan terbaru untuk versi summary link itu, dengan waktu suntingan tanpa nama penyunting;
  - nama pembicara saat ini, hanya untuk link yang menyamarkan nama. Nama itu hanya dipakai server.
- **Penyamaran:**
  - diterapkan ke kolom teks suntingan saja (`mapMindMapDocText`, `mapConceptDocText`), bukan id atau penanda;
  - modal Bagikan memberi tahu bahwa suntingan ikut tampil versi terbarunya, dan bahwa nama yang diketik sendiri
    tidak ikut disamarkan.
- **Penanda:**
  - di halaman link: "Disunting manusia, {waktu}";
  - di halaman rekaman: "Disunting {nama}, {waktu}";
  - catatan kaki link menjelaskan bahwa summary adalah salinan, sedangkan peta yang disunting selalu terbaru.
- **Unduh PNG/PDF** di mind map dan peta konsep (`map-download.tsx`), juga di peta brain:
  - peta konsep: SVG disalin tanpa geser dan zoom, warna token diganti nilai nyata, lalu digambar ke kanvas;
  - mind map: digambar sebagai kerangka bertingkat, dengan warna, penanda, dan catatan;
  - PDF: gambar yang sama dicetak lewat dialog cetak browser.
- **Tes:**
  - tes database di `share-links.test.ts`: link lama ikut menampilkan suntingan baru, nama tersamar di link anonim,
    dan versi tim tidak menampilkan suntingan versi dasar;
  - PNG diperiksa di browser.

**Status 27 November 2026, potongan 5 (versi AI baru dan peta brain):** selesai di `fase-1`, belum di produksi. Dengan
ini kelima potongan bagian 35 selesai.
- **"Ada versi AI baru":**
  - sidik mind map dan peta konsep AI saat ini dibandingkan dengan `source_hash` suntingan;
  - bila berbeda, tampil tanda dengan pilihan Suntingan, Versi AI, dan Bandingkan (berdampingan di layar lebar);
  - yang boleh menyunting juga mendapat "Ganti dengan versi AI": suntingan diganti versi AI dan sidiknya diperbarui,
    sementara suntingan lama tetap ada di Riwayat;
  - catatan: mengganti nama pembicara juga mengubah teks AI, jadi tanda ini bisa muncul setelah pembicara diberi
    nama.
- **Peta brain:**
  - saat "Susun ringkasan brain", peta konsep rekaman yang sudah disunting (`loadConceptEdits`) menggantikan peta
    otomatis dan konsep ekstraksinya sebagai bahan penyatuan;
  - Main dan Private Brain memakai suntingan summary dasar; Collective Brain memakai suntingan versi timnya.
- **Perbaikan kecil:** baris suntingan yang dibuat saat penyunting dibuka tanpa perubahan tidak lagi dianggap
  "disunting".
- **Tes:**
  - `concept-doc.test.ts` (`conceptDocToPeta`);
  - `map-edits.test.ts`: bahan brain per versi, dan sidik yang diperbarui.
- **Diperiksa di browser:** tanda, Bandingkan, dan Ganti dengan versi AI.

## 36. Perbaikan temuan LOW release-gate (1 Desember 2026)

Pemilik meminta lanjut tanpa ditanya setelah semua bagian yang disepakati masuk produksi. Yang dikerjakan hanya temuan
LOW yang aman dan jelas perbaikannya; yang butuh keputusan produk tetap menunggu pemilik. Sumber temuan:
`git show c296be9:docs/RELEASE_REPORT.md` (bagian 34/29/30/F5.4) dan `git show b4a25dc:docs/RELEASE_REPORT.md`
(bagian 35).

### Diperbaiki

- **Rantai gagal dimulai setelah status `queued`** (29/30 LOW 2): rute "Buat summary" dan "Susun ulang summary"
  mengembalikan status rekaman ke keadaan semula bila Workflow gagal dibuat, lalu membalas 503. Rekaman tidak lagi
  menunggu 45 menit sampai dianggap macet. Risiko yang diterima: bila Workflow sebenarnya sudah dibuat tetapi
  pemanggilannya melempar galat (mis. timeout), status dikembalikan selagi rantai baru mulai, sehingga klik ulang bisa
  memulai rantai kedua. Pemicunya langka dan hanya menyentuh rekaman pemilik sendiri.
- **Service worker** (29/30 LOW 4, 8, 9):
  - nomor generasi: salinan yang pengambilannya selesai sesudah Keluar tidak ditulis lagi;
  - respons yang ditahan menunggu laporan halaman juga dibersihkan saat halaman melapor, bukan hanya saat navigasi
    berikutnya;
  - cache statis dipangkas paling sering sekali per 20 berkas baru, bukan pada setiap berkas.
- **Simpan peta melewati batas ukuran database** (35 LOW 2): batas aplikasi 200 KB kini dihitung dalam byte UTF-8
  (sebelumnya jumlah karakter, jadi teks beraksara non-Latin bisa lolos lalu ditolak database), dan galat CHECK
  `23514` yang tersisa menjadi "Isi peta tidak sah" (400), bukan galat server.
- **Indeks FK** (35 LOW 3): migrasi `0035` menambah indeks `map_edits.edited_by`, `map_edits.locked_by`, dan
  `map_edit_versions.saved_by`. Hanya menambah, jadi aman untuk produksi.
- **Celah tes** (29/30 LOW 11, 35 LOW 4): tes database untuk menghapus rekaman tanpa baris `brain_recordings`, link
  berbagi summary dasar yang tetap hidup setelah rekaman keluar dari Main Brain, `context_summary` Main Brain yang
  tidak terhapus; tes unit untuk batas ukuran dalam byte.
- **Migrasi `0035` sudah dijalankan** di database bersama (1 Desember 2026).

### Dicatat sebagai keputusan (tanpa perubahan kode)

- **Kamus Main Brain untuk rekaman netral** (29/30 LOW 5): pengecualian yang disengaja dari bagian 30. Kamus hanya
  membantu ejaan istilah saat transkripsi dan tidak membawa preferensi atau profil pengetahuan pribadi.
- **Salinan offline setelah sesi habis tanpa Keluar** (29/30 LOW 3) dan **cache dihapus sebelum Keluar terbukti
  berhasil** (29/30 LOW 6): risiko yang diterima. Di perangkat bersama, pengguna perlu menekan Keluar.

### Keputusan pemilik 1 Desember 2026: peta yang dikembalikan ke versi AI memakai versi AI

35 LOW 1: setelah "Kembalikan ke versi AI" (atau "Ganti dengan versi AI") lalu tersimpan, peta brain memakai peta
konsep yang tersimpan sebagai suntingan, bukan konsep ekstraksi rekaman itu. Keputusan: **dokumen yang sama dengan
versi AI tidak dianggap suntingan.**
- Penyunting mengirim tanda `asli` bila dokumen yang disimpan sama dengan versi AI saat ini. Server lalu mengosongkan
  `edited_at` dan `edited_by`, jadi:
  - pembaca dan link berbagi melihat versi AI, tanpa keterangan "Disunting";
  - "Susun ringkasan brain" kembali memakai peta otomatis dan konsep ekstraksi rekaman itu.
- Suntingan sebelumnya tetap bisa dipulihkan lewat Riwayat.
- Saat penyunting dibuka dan baris suntingan tidak berisi suntingan (`edited_at` kosong), dokumennya diganti versi AI
  terbaru beserta sidiknya. Sebelumnya, versi AI lama yang tersimpan saat penyunting pertama dibuka ikut dipakai lagi
  walau summary sudah disusun ulang.
- Tanda `asli` hanya memengaruhi rekaman yang boleh disunting pemanggilnya. Release-gate mencatat MEDIUM: server
  memercayai tanda itu, jadi editor versi tim bisa menyembunyikan suntingan tim (tetap ada di Riwayat). Menunggu
  keputusan pemilik; saran perbaikannya server membandingkan dokumen dengan versi AI yang disusun sendiri.
- LOW: mengembalikan ke versi AI dalam sesi yang sama tidak menyalin suntingan sesi itu ke Riwayat.
- **Tes:** `tests/db/map-edits.test.ts` ("dikembalikan ke versi AI").

### Menunggu keputusan pemilik

- 29/30 LOW 1 (susun ulang yang gagal tidak dilanjutkan "Proses ulang"), 7, 10.
- 35 LOW 5, 6 (`window.confirm`), 7–9 (pantau CPU, kanvas di HP, peringatan koneksi), 10 (sesuai rancangan).

## 37. Model teks DeepSeek (10 Desember 2026)

Jatah harian Workers AI (10.000 neuron, dipakai bersama server lokal dan produksi) sering habis, dan pemakan
terbesarnya model teks gemma-sea-lion. Pemilik memutuskan memindahkan semua pekerjaan teks ke DeepSeek.

### Keputusan pemilik

- **Privasi dan biaya: setuju.** Transkrip dan summary dikirim ke API DeepSeek, yang berbayar per token dari saldo
  yang diisi di muka. Ini pengecualian dari aturan "tetap di paket gratis" untuk model teks saja.
- **Model:** `deepseek-chat` (bukan `deepseek-reasoner`, yang terlalu lambat untuk batas waktu langkah Workflow).
- **Cadangan:** bila panggilan DeepSeek gagal (jaringan, batas laju, saldo habis, atau balasan tidak sesuai skema),
  permintaan yang sama dikirim ke Workers AI gemma-sea-lion. Bila `DEEPSEEK_API_KEY` kosong, aplikasi langsung
  memakai Workers AI seperti sebelumnya.
- **Set uji:** tidak dijalankan dulu; pemilik menilai mutu DeepSeek sudah jelas lebih baik.

### Yang tetap di Workers AI

DeepSeek tidak menyediakan ubah suara ke teks maupun embedding, jadi Whisper (bahasa Jawa dan Sunda) dan bge-m3
(penyatuan konsep, saran koneksi) tetap di Workers AI. Pemakaian jatahnya kecil. Deepgram dan Gemini TTS tidak
berubah.

### Rancangan

- `src/lib/ai/deepseek.ts`: `DeepSeekJsonGenerator` memanggil `https://api.deepseek.com/chat/completions` dengan
  `response_format: {type: "json_object"}`; keluarannya tetap divalidasi Zod. Nama model di catatan pemakaian:
  `deepseek/deepseek-chat`.
- `FallbackJsonGenerator` (`src/lib/ai/fallback.ts`): mencoba DeepSeek, lalu Workers AI bila gagal.
- `textGenerator(env)` (`src/lib/ai/text.ts`) memilih penyedia; semua pemanggil teks (rekaman, brain, rekap, "Perbarui
  mind map", saran koneksi) memakainya.
- Secret Worker `DEEPSEEK_API_KEY` (`cloudflare.config.ts`); di `.env.local` diisi pemilik, di Cloudflare diisi
  pemilik lewat `npx wrangler secret put DEEPSEEK_API_KEY`. Tanpa secret itu produksi tetap berjalan dengan Workers
  AI.
- Permintaan keluar: tiap panggilan DeepSeek dihitung satu dari 50 per pemanggilan Worker. Unit per instance
  (`chain.ts`) tetap; cadangan hanya menambah panggilan saat DeepSeek gagal.

### Perbaikan MEDIUM release-gate bagian 37 (atas izin pemilik, 10 Desember 2026)

- **Batas waktu:** satu panggilan DeepSeek paling lama 120 detik (cadangan Workers AI tetap 240 detik). Langkah yang
  memanggil model teks lebih dari sekali, yaitu "summary" (2–4 panggilan) dan "sesuaikan" di brain (summary dan
  bagian khusus), memakai batas langkah 30 menit, bukan 10 menit.
- **Konfirmasi penyatuan konsep brain:** paling banyak 8 kelompok (160 pasangan) per penyatuan. Pasangan ragu
  selebihnya dianggap berbeda, sesuai aturan "bila ragu, anggap berbeda". Dengan begitu fetch DeepSeek di langkah
  "gabung-konsep" tetap jauh di bawah 50 permintaan keluar.
- **Galat saat membaca isi balasan DeepSeek** (jaringan putus, batas waktu) bisa diulang; hanya balasan yang bentuknya
  salah yang tidak diulang.
- **Kunci salah atau saldo habis (401/402):** generator teks berhenti mencoba DeepSeek untuk sisa instance itu dan
  langsung memakai Workers AI; log mencatat "kunci atau saldo DeepSeek bermasalah". Bila cadangan juga gagal, pengguna
  melihat "Layanan AI sedang tidak tersedia…" (bukan pesan jatah harian), karena pemulihannya menunggu pemilik
  mengisi saldo.

## 38. Perbaikan MEDIUM `asli`, temuan LOW lama, dan alat pengembangan (11 Desember 2026)

Atas permintaan pemilik ("Perbaiki nomor 1 sampai 3"), 11 Desember 2026: MEDIUM `asli` bagian 36, temuan LOW lama
yang tersisa, dan advisori audit alat pengembangan.

### MEDIUM `asli`: segel versi AI

- Server menyusun versi AI mind map dan peta konsep saat halaman dirender, lalu menyegel sidiknya dengan HMAC
  (`src/lib/maps/ai-seal.ts`). Kuncinya diturunkan lewat HKDF dari rahasia `SHARE_TOKEN_KEY` yang sudah ada, terpisah
  dari kunci enkripsi token link. Tidak ada rahasia baru.
- Penyunting mengirim `ai: { sidik, segel }` hanya bila dokumennya sama persis dengan versi AI. Rute `peta` memutuskan
  `asli` sendiri: segel sah untuk rekaman, brain, dan jenis peta yang sama, **dan** sidik dokumen yang dikirim cocok.
  Tanda `asli` dari browser tidak dibaca lagi. Tanpa kunci, dokumen selalu dianggap suntingan.
- Dokumen yang isinya sama tetapi urutan kuncinya berbeda dianggap suntingan (sikap hati-hati).
- **LOW 36 Riwayat:** mengembalikan ke versi AI kini menyalin suntingan yang tersimpan dalam sesi yang sama ke
  Riwayat lebih dulu, kecuali versi itu sudah punya salinan.

### Temuan LOW yang diperbaiki

- **28/31/32:**
  - kotak cari ikut berubah saat alamat berubah dari luar (tombol Kembali), tanpa menimpa ketikan;
  - halaman di luar jangkauan menampilkan tautan ke halaman terakhir;
  - `aria-current` dibuang dari teks "Halaman n dari N";
  - modal Bagikan hanya tertutup bila tekanan dimulai di latar (menyeret teks keluar kotak tidak menutupnya);
  - cast `as ShareDuration` diganti pencarian di daftar pilihan;
  - `listBrains` dibatasi 300 brain (`MAX_BRAINS_LISTED`); daftar lengkap tetap di Beranda yang berhalaman.
- **33:**
  - tes database jalur anggota Collective Brain untuk `listExtractions`;
  - bacaan hubungan tersimpan di `mergeBrainConcepts` dibatasi 2000, yang paling sering disebut lebih dulu;
  - peta konsep menyetel ulang pilihan, awan terbuka, dan posisi pandang saat bentuk petanya berubah;
  - judul awan "Lain-lain" di link berbagi diterjemahkan saat dibaca;
  - rujukan nomor dari AI: nilai rusak dibuang satu per satu (`numberList`), rujukan antarbutir yang rusak menjadi 0
    sehingga butirnya dilewati;
  - PageRank melewati sisi berbobot 0 (tidak lagi NaN);
  - kunci cache tata letak awan memuat urutan rank;
  - komentar hubungan peta ringkas disesuaikan, dan `relationsOf` tidak menyalin array per penambahan.
- **29/30:**
  - "Proses ulang" setelah susun ulang summary gagal di tengah tetap menyusun ulang: kolom baru
    `recordings.resummary_pending` (migrasi `0036`, hanya menambah, sudah dijalankan 11 Desember 2026) diisi saat
    "Susun ulang summary", dikosongkan setelah summary baru tersimpan atau bila rantai gagal dimulai;
  - pilihan jenis sesi di panel "Buat summary" mengikuti prop;
  - status rekaman dari satu sumber (`src/lib/recordings/status.ts`), dan cast `quality` diganti Zod.
- **35:**
  - cast `as MindMapDoc` / `as ConceptDoc` diganti hasil validasi yang membawa jenisnya (`ParsedMapDoc`);
    `getContext("2d")!` diganti pemeriksaan;
  - `window.confirm` di penyunting (hapus simpul, Kembalikan ke versi AI, Ganti dengan versi AI) diganti dialog
    aplikasi (`useConfirm`);
  - menggeser konsep di kanvas memperbarui posisi paling banyak sekali per bingkai layar;
  - peringatan "Koneksi bermasalah" bila perpanjangan kunci gagal dua kali beruntun.
- **37:** binding `AI` disempitkan di satu tempat (`aiRunner`, dengan pemeriksaan bentuk); tes untuk balasan kosong
  atau terpotong.

### Dicatat sebagai keputusan (tanpa perubahan kode)

- Cari 1–2 huruf tidak memakai indeks trigram: kueri tetap disaring per pemilik lebih dulu, jadi ringan untuk jumlah
  rekaman per pengguna saat ini.
- 35 LOW 7 (CPU konversi dokumen AI per render) tetap dipantau; 35 LOW 10 sesuai rancangan.
- `window.confirm` di panel anggota brain dan Kelola Link dibiarkan (di luar temuan).

### Alat pengembangan

- `@cloudflare/vite-plugin` 2.0.3 (sebelumnya tag `beta`), `cf` 1.1.0, `@vinext/cloudflare` 1.5.1, `vinext` 1.4.8,
  `cross-spawn` 7.1.2. Audit dependency: 0 critical dan 0 high (sebelumnya 1 critical dan 5 high); sisa 14 moderate.
- Server pengembangan sempat memperingatkan bahwa berkas `middleware` sebaiknya bernama `proxy`. Sudah diubah 18 Desember
  2026: `src/middleware.ts` menjadi `src/proxy.ts` dengan ekspor `proxy`, isinya sama.

### Perbaikan temuan release-gate bagian 38 (11–18 Desember 2026)

Atas izin pemilik: MEDIUM `useConfirm` (11 Desember), lalu semua LOW (18 Desember, "perbaikan temuan LOW kemudian
merge ke main").

- **`useConfirm`:** setiap pertanyaan selalu dijawab, paling lambat dengan "tidak": saat ditimpa pertanyaan baru,
  saat dialog ditutup browser, atau saat komponen dilepas.
- **Segel terikat versi summary:** pesan HMAC memuat `created_at` summary (`summaryAt`, info HKDF `v2`). Rute `peta`
  membaca `created_at` summary yang berlaku (`currentSummaryAt`). Setelah summary disusun ulang, versi AI lama yang
  dikirim ulang tercatat sebagai suntingan. Segel lama (v1) di halaman yang masih terbuka juga dianggap suntingan.
- **Kecil:**
  - `aiRunner` memakai `async`, jadi galat langsung dari binding menjadi penolakan promise;
  - `numberList` hanya menerima teks angka desimal (bukan `"0x10"` atau `"1e2"`);
  - komentar ternary `toEdit`;
  - kotak cari ikut berubah saat Kembali ke kata yang sama dengan pencarian terakhir.
- **Indeks `relations_brain_support_idx`:** pada `(brain_id, support desc, from_concept, to_concept)`, sesuai urutan
  bacaan hubungan tersimpan. Migrasi `0037` hanya menambah indeks dan sudah dijalankan 18 Desember 2026.
- **Daftar brain:** `listBrains` mengembalikan `{ items, truncated }`. Brain yang memuat rekaman diurutkan tepat
  setelah Main Brain, jadi versi summary dan Kelola Link tidak terpotong batas 300. Bila terpotong, halaman Rekam,
  Upload, dan bagian Brain di rekaman menampilkan catatan.
- **Kanvas peta konsep:** simpul dimemo (`ConceptNode`), sehingga menggeser hanya menggambar ulang simpul yang digeser.
- **Tes database:**
  - kembali ke versi AI tanpa suntingan sesi, atau dengan versi basi, tidak menambah Riwayat;
  - `currentSummaryAt` terbaca penyunting, tidak oleh orang luar;
  - urutan dan penanda terpotong `listBrains`;
  - pembersihan tes `listExtractions` lewat `finally`.
- **Uji produksi 18 Desember 2026** (pemilik login): lulus untuk `?halaman=999`, kotak cari dan tombol Kembali,
  dialog konfirmasi penyunting peta (Esc dan Batal), dan modal Bagikan. "Hapus simpul" dan menyimpan versi AI tidak
  diuji di produksi karena mengubah data sungguhan.
- **Temuan uji produksi (sejak bagian 35):** setelah "Selesai menyunting", putaran "perpanjang" yang terlambat bisa
  terkirim sesudah "lepas" dan ditolak 409, tanpa terlihat oleh pengguna. Diperbaiki: penyunting ditandai berhenti
  sebelum melepas kunci, dan putaran perpanjang memeriksa tanda itu tepat sebelum dan sesudah memanggil server.
- **Dibiarkan:** catatan kinerja tanpa perubahan (urutan kunci cache awan, biaya segel per render di bawah 1 ms).
  Penerusan `resummaryPending` oleh rute retry diuji lewat tes penanda di `main-brain-optional`.

## 39. Perapian codebase, keamanan, dan efisiensi database (19 Desember 2026)

Hasil pemeriksaan codebase atas permintaan pemilik. Pemilik menyetujui paket A sampai D, batas hariannya, dan
penghapusan indeks `concepts_embedding_idx`. Tidak ada framework, ORM, atau layanan baru.

### A. Keamanan

- **Batas harian per pengguna** (memenuhi janji bagian 12), hari dihitung menurut waktu Jakarta:
  - 10 rekaman baru, dihitung saat rekaman dibuat. Rekaman yang sudah dibuat selalu boleh diselesaikan dan disimpan, jadi
    orang yang sedang merekam tidak pernah ditolak di akhir. Menghapus rekaman tidak mengembalikan jatah;
  - 5 jam audio, dihitung dari catatan transkripsi di `usage_log`. Setelah lewat, rekaman baru ditolak sampai besok.
    Batas ini diperiksa sekali lagi tepat sebelum transkripsi dimulai, karena beberapa rekaman bisa dibuat lebih dulu.
    Yang melewati batas ditandai gagal dengan pesan yang jelas; audionya tetap tersimpan dan bisa diproses ulang besok;
  - **transkripsi bergiliran** (keputusan pemilik, 21 Desember 2026): satu rekaman sekaligus per pengguna, sehingga batas
    5 jam memakai audio yang benar-benar tercatat. Durasi palsu dari browser yang dimodifikasi kini paling banyak
    meloloskan satu rekaman yang kepanjangan per hari, bukan sepuluh. Rekaman lain menunggu dengan keterangan
    "Menunggu rekaman lain selesai ditranskripsi" dan diperiksa tiap menit. Rekaman yang sudah mulai
    selalu diselesaikan, kecuali audio hari itu melewati 9 jam (batas ditambah satu rekaman terpanjang). Total berkas
    satu rekaman paling besar 500 MB;
  - 20 permintaan AI tambahan: susun ulang summary, rekap, proses ulang, bagian khusus, saran koneksi, summary brain,
    dan summary versi brain. "Buat summary" pertama sebuah rekaman tidak dihitung, karena sudah dibatasi jatah rekaman.
  - Hitungan ada di tabel `daily_usage` (RLS, satu baris per pengguna per hari) dengan satu pernyataan atomik, jadi
    permintaan serentak tidak bisa melewati batas. Angkanya di `src/lib/quota/limits.ts`.
- **Header keamanan** di semua balasan Worker (`src/lib/security/headers.ts`): HSTS, `nosniff`, larangan dibingkai,
  `Referrer-Policy`, dan `Permissions-Policy` (hanya mikrofon). CSP: aturan yang pasti aman ditegakkan
  (`frame-ancestors`, `base-uri`, `object-src`, `form-action`); kebijakan lengkap masih mode lapor.

### B. Database

- Bacaan murni memakai `readAsUser` (HTTP), bukan `withUser` (WebSocket).
- Satu baris dibaca lewat `firstRow` (`src/lib/db/rows.ts`): `null` hanya bila barisnya tidak ada. Baris yang bentuknya
  salah melempar galat, tidak tampil sebagai "tidak ditemukan".
- `withUser` menyetel peran dan identitas dalam satu pernyataan, hemat satu perjalanan ke database.
- Baris rekaman dan potongan audio tidak lagi dibaca dua kali di halaman rekaman.
- Indeks baru untuk kunci asing yang dipakai saat menghapus rekaman, brain, dan konsep. Indeks HNSW
  `concepts_embedding_idx` dihapus: pencarian konsep selalu dihitung persis per brain, jadi indeksnya tidak pernah
  terpakai.
- **Tidak dikerjakan:** menggabung banyak kueri halaman menjadi satu permintaan. Diukur, hasilnya tidak lebih cepat.

### C. Kerapian dan git

- Kode dan paket yang tidak dipakai dihapus; versi `latest` di `package.json` diganti versi pasti.
- `README.md`, `.gitattributes` (akhir baris LF), dan CI GitHub Actions (`npm run check` dan build) tanpa rahasia.

### D. Arsitektur

- Rute API hanya memeriksa masukan dan menyusun balasan; kueri ada di `src/lib/<bidang>/store.ts`. Aturan lint menolak
  impor `lib/db` di `src/app/api/`.
- Pemeriksaan login rute API ada di satu tempat (`userRoute` di `src/lib/api/route.ts`).
- `workflow.ts`, `RecordingBody`, dan `Recorder` dipecah menurut tanggung jawab tanpa mengubah perilaku. Nama langkah
  Workflow tidak diubah, supaya pemrosesan yang sedang berjalan saat deploy tetap bisa dilanjutkan:
  - tahap pemrosesan di `src/lib/pipeline/stages/`; `workflow.ts` hanya memilih unit berikutnya;
  - pemotongan audio di `src/lib/recordings/capture-session.ts`, tanpa React, dengan tes;
  - keadaan perekam di `use-recorder.ts`, antrean unggah di `use-chunk-uploads.ts`.

## 40. Halaman rekaman bertab (22 Desember 2026)

Keluhan pemilik: halaman detail rekaman terlalu panjang digulir. Keputusan pemilik 22 Desember 2026, lewat tanya jawab:

- **Bentuk:** tab. Hanya bagian yang dipilih yang tampil. Navbar menempel di atas saat digulir dan bisa digeser ke samping
  di HP.
- **Di atas navbar, selalu tampil:** judul, status, pilihan versi brain, panel versi brain, pemberitahuan susun ulang,
  Inti, lalu brain dan saran koneksi, lalu rekap suara (perubahan 23 Desember 2026: sebelumnya di tab Brain dan Rekap).
- **Di bawah semua tab, selalu tampil:** penilaian summary ("Apakah summary ini berguna?"), tidak terikat ke tab mana
  pun (perubahan 23 Desember 2026: sebelumnya di bawah Inti).
- **Urutan tab:**
  1. **Poin Kunci:** poin kunci, tema dan kutipan (interview), tombol bagian khusus, pembagian tugas (rapat), dan
     rincian per topik;
  2. **Tindak Lanjut** (mati secara bawaan);
  3. **Uji Pemahaman** (mati secara bawaan, hanya rekaman pembelajaran);
  4. **Peta Pengetahuan:** mind map dan peta konsep, tanpa daftar konsep;
  5. **Daftar Konsep:** konsep per kelompok, dengan definisi dan hubungannya;
  6. **Pembicara:** daftar pembicara dengan lama bicara. Klik satu pembicara untuk melihat kartunya (ringkasan, ganti
     nama, dengar ucapannya saja) dan semua ucapannya. Ucapan dimuat saat tab dibuka (`GET
     /api/recordings/[id]/speakers/[speaker]`), supaya transkrip tidak terkirim dua kali bersama halaman, dan dimuat
     lagi setiap kali tab dibuka kembali supaya koreksi transkrip ikut tampil;
  7. **Transkrip:** transkrip lengkap, langsung terbuka;
  8. **Zona Berbahaya** (hanya pemilik rekaman).
  Tab **Brain dan Rekap** dihapus 23 Desember 2026, beserta sakelarnya di Pengaturan; isinya pindah ke atas navbar.
  Pilihan `brain` yang sudah tersimpan di `recording_tabs` diabaikan.
- **Tindak lanjut dan uji pemahaman** tetap disusun AI. Mematikan tab hanya menyembunyikannya, jadi isinya langsung ada
  saat dinyalakan, tanpa jatah AI.
- **Pengaturan:** di `/pengaturan`, disimpan per akun (kolom `profiles.recording_tabs`, migrasi `0039`). Poin Kunci dan
  Zona Berbahaya selalu tampil; tab lain bisa dimatikan. Hanya berlaku untuk halaman rekaman. Link berbagi dan halaman
  brain tidak berubah.
- **Tab terbuka:** Poin Kunci, atau tab pertama yang ada. Tab yang dipilih tercatat di alamat (`?bagian=transkrip`).
  Hasil pencarian (`?segmen=`) membuka tab Transkrip, walaupun tab itu dimatikan di Pengaturan. Bila tab yang terbuka
  tidak ada di versi lain (mis. versi brain tanpa summary), halaman kembali ke tab pertama.
- **Cap waktu di Poin Kunci, Tindak Lanjut, dan Uji Pemahaman** memutar audio dan pindah ke tab Transkrip di bagian itu.
- **Rekaman tanpa summary** (mis. "Transkrip siap"): hanya Pembicara, Transkrip, dan Zona Berbahaya,
  dengan tombol "Buat summary" di atas navbar.

## 41. Open API, OAuth, dan halaman admin (23 Desember 2026)

Rencana pemilik: aplikasi lain (buatan pemilik, kelak juga dijual) bisa merekam lewat mikrofon perangkatnya sendiri dan
membaca intisari rekaman, dengan akses sesuai akun Soedirman-Talx yang dihubungkan. Keputusan pemilik 23 Desember 2026,
lewat tanya jawab:

- **Cara aplikasi masuk:** OAuth 2.0 ("Hubungkan akun Soedirman-Talx"), bukan SSO. Aplikasi lain tetap punya login
  sendiri. SSO (OpenID Connect) bisa ditambah kelak di atas OAuth tanpa membongkar apa pun.
- **Jenis aplikasi:** aplikasi dengan server sendiri (klien rahasia: `client_secret` + PKCE) lebih dulu. Aplikasi HP atau
  desktop tanpa server (klien publik, PKCE tanpa secret) menyusul.
- **Merekam:** aplikasi merekam lewat mikrofon perangkatnya, lalu mengirim audio per potongan selama rekaman berjalan,
  memakai alur potongan yang sama dengan perekam web: buat rekaman, unggah potongan lewat Worker (yang memeriksa isi
  dan ukuran sebelum menyimpan ke R2), lalu selesaikan. (Koreksi 24 Desember 2026: alur yang ada tidak memakai tautan R2
  bertanda tangan.) Batas 5 jam audio per hari, transkripsi bergiliran, ukuran, dan pemeriksaan jenis file tetap berlaku.
  Rekaman masuk ke Main Brain pengguna seperti rekaman biasa, dengan label sumber aplikasinya.
- **Jangkauan baca:** aplikasi hanya membaca rekaman yang dibuatnya sendiri, beserta versi summary-nya di Team Brain
  tempat rekaman itu dimuat. Rekaman lain milik pengguna tidak terbaca. (Tafsiran ini perlu dikonfirmasi pemilik.)
- **Isi intisari** (`GET /api/v1/recordings/{id}/intisari`): data rekaman (judul, tanggal, durasi, jenis sesi, status,
  jumlah pembicara), Inti, poin kunci dengan cap waktu, dan mind map sebagai pohon JSON. Aplikasi pemanggil yang
  menggambar tampilannya. Rincian topik, rekap suara, dan transkrip bisa menjadi scope terpisah kelak.
- **Hasil:** polling `GET /api/v1/recordings/{id}` (status, kemajuan, `Retry-After`). Tanpa webhook.
- **Scope awal:** `recordings:write` (membuat dan mengunggah rekaman) dan `recordings:read` (status dan intisari rekaman
  milik aplikasi itu).
- **Kontrak API:** `/api/v1/…`, terpisah dari rute internal. Spesifikasi OpenAPI 3.1 dibuat dari skema Zod, disajikan di
  `/api/v1/openapi.json`. Galat memakai format RFC 9457 dengan kode stabil.
- **Token:** token akses berumur pendek (1 jam) dan token refresh (30 hari, diputar setiap dipakai). Hanya hash SHA-256
  yang disimpan. Pengguna melihat dan mencabut izin aplikasi di Pengaturan → "Aplikasi terhubung".
- **Jatah:** setiap aplikasi punya batas rekaman per hari sendiri, supaya satu aplikasi tidak menghabiskan jatah AI
  bersama. Pembatasan laju per aplikasi.
- **Admin:**
  - pemilik adalah **superadmin**, diisi manual lewat skrip `scripts/set-superadmin.mjs <email>` yang dijalankan pemilik
    dengan `node --env-file=.env.local` (tidak bisa dipilih sendiri dari aplikasi);
  - superadmin mengangkat **admin** dengan izin per bidang: `apps` (kelola aplikasi API) dan `users` (kelola pengguna);
  - **halaman admin** (`/admin`): Aplikasi (daftar, buat, ubah, nonaktifkan, buat ulang secret; secret tampil sekali),
    Pengguna (daftar, cari, pemakaian hari ini, nonaktifkan), dan Admin (khusus superadmin);
  - admin **tidak bisa membuka isi rekaman** siapa pun: data pengguna untuk admin hanya lewat fungsi database yang
    mengembalikan nama, email, dan angka pemakaian;
  - tautan ke halaman admin ada di Pengaturan (hanya terlihat oleh admin), supaya header tidak butuh kueri tambahan.
- **Akun dinonaktifkan** (`profiles.disabled_at`): ditegakkan di database. `readAsUser` dan `withUser` menyetel identitas
  lewat fungsi `set_app_user` yang menolak akun nonaktif, jadi semua data akun itu tertutup tanpa kueri tambahan. Rute API
  menjawab 403 "Akun ini dinonaktifkan admin.", dan Beranda menampilkan penjelasannya. Link berbagi yang sudah dibuat
  tetap terbuka. Superadmin tidak bisa dinonaktifkan, dan admin tidak bisa menonaktifkan dirinya sendiri.
- **Urutan pengerjaan:**
  1. peran admin, tabel aplikasi, akun nonaktif, dan halaman admin;
  2. OAuth: halaman persetujuan, token akses dan refresh, pencabutan, dan "Aplikasi terhubung";
  3. API v1: rekaman, potongan, selesai, status, dan intisari, ditambah dokumen OpenAPI;
  4. kelak: klien publik (HP/desktop), SSO, dan scope tambahan.
- **Paket gratis:** jatah Workers AI 10.000 neuron per hari dipakai bersama oleh semua pengguna dan aplikasi. Batas
  rekaman per aplikasi menjaga jatah itu selama fase testing.

### 41.2 Tahap 2: OAuth (23 Desember 2026)

Rancangan teknis server otorisasi, mengikuti OAuth 2.0 (RFC 6749), PKCE (RFC 7636), dan pencabutan token (RFC 7009):

- **Alur:** authorization code dengan PKCE `S256` wajib, untuk klien rahasia (`client_secret`). `client_id` adalah id
  aplikasi di `api_clients`.
- **Halaman persetujuan** `/oauth/authorize?response_type=code&client_id=…&redirect_uri=…&scope=…&state=…&
  code_challenge=…&code_challenge_method=S256`:
  - belum masuk: ke `/masuk`, lalu kembali ke halaman ini (`next` hanya menerima `/undangan/…` dan `/oauth/authorize?…`);
  - `client_id` atau `redirect_uri` tidak sah: halaman galat, tanpa mengalihkan ke mana pun;
  - galat lain (scope, PKCE): dialihkan ke `redirect_uri` dengan `error=…` dan `state`;
  - pengguna melihat nama aplikasi, keterangannya, dan izin yang diminta, lalu memilih "Izinkan" atau "Tolak".
- **Kode otorisasi:** berlaku 10 menit dan sekali pakai. Kode yang dipakai ulang mencabut semua token hasil kode itu.
- **`POST /api/oauth/token`** (tanpa sesi; klien masuk lewat `client_secret_basic` atau `client_secret_post`, isian
  `application/x-www-form-urlencoded` atau JSON):
  - `grant_type=authorization_code`: `code`, `redirect_uri`, `code_verifier`;
  - `grant_type=refresh_token`: `refresh_token`. Token refresh diputar setiap dipakai; token lama yang dipakai lagi
    mencabut seluruh rangkaiannya (deteksi pencurian token);
  - jawaban: `access_token` (1 jam), `refresh_token` (30 hari), `token_type: "Bearer"`, `expires_in`, `scope`;
  - galat format RFC 6749: `invalid_client` (401), `invalid_grant`, `invalid_request`, `unsupported_grant_type` (400).
- **`POST /api/oauth/revoke`** (RFC 7009): mencabut token beserta rangkaiannya; selalu 200 untuk token yang tidak dikenal.
- **Penyimpanan:** `oauth_grants` (izin pengguna per aplikasi), `oauth_codes`, dan `oauth_tokens` (hash SHA-256 saja,
  dengan `family_id` untuk rangkaian rotasi). Tabel kode dan token tidak bisa dibaca atau ditulis aplikasi secara
  langsung; semuanya lewat fungsi SECURITY DEFINER `oauth_*` yang memeriksa aplikasi aktif, secret, alamat redirect,
  PKCE, masa berlaku, izin yang belum dicabut, dan akun yang tidak nonaktif.
- **Token akses untuk API v1 (tahap 3):** `oauth_resolve_access` mengembalikan pengguna, aplikasi, dan scope dari token
  yang masih sah.
- **Pengaturan → "Aplikasi terhubung":** daftar aplikasi yang diberi izin, dengan tombol "Cabut izin" yang mencabut izin
  dan semua tokennya.
- **CSRF:** persetujuan dikirim sebagai JSON dari halaman sendiri, dan rute memeriksa header `Origin`.

### 41.3 Tahap 3: API v1 (24 Desember 2026)

Semua rute `/api/v1/…` memakai token akses OAuth di header `Authorization: Bearer stx_at_…`. Token diperiksa lewat
`oauth_resolve_access`, lalu semua kueri berjalan atas nama penggunanya (`readAsUser`/`withUser`), jadi Row Level
Security tetap berlaku. Di atas itu, aplikasi hanya melihat rekaman yang dibuatnya sendiri (`recordings.client_id`).

| Rute | Scope | Kegunaan |
|---|---|---|
| `POST /api/v1/recordings` | `recordings:write` | Membuat rekaman. Header `Idempotency-Key` membuat percobaan ulang mengembalikan rekaman yang sama |
| `PUT /api/v1/recordings/{id}/chunks/{seq}` | `recordings:write` | Mengunggah satu potongan audio (sama dengan perekam web) |
| `POST /api/v1/recordings/{id}/finish` | `recordings:write` | Menutup unggahan dan memulai pemrosesan |
| `GET /api/v1/recordings` | `recordings:read` | Daftar rekaman buatan aplikasi ini, terbaru dulu, dengan `cursor` |
| `GET /api/v1/recordings/{id}` | `recordings:read` | Status dan kemajuan; `Retry-After` selama diproses |
| `GET /api/v1/recordings/{id}/intisari` | `recordings:read` | Data rekaman, Inti, poin kunci dengan cap waktu, dan mind map (pohon JSON). `?brain=` untuk versi Team Brain |
| `GET /api/v1/openapi.json` | tanpa token | Spesifikasi OpenAPI 3.1 |

- **Summary rekaman dari aplikasi lain mengikuti pengaturan pengguna** (keputusan pemilik 24 Desember 2026): disusun
  langsung bila "Buat summary otomatis" menyala; bila mati, rekaman berhenti di `transcribed` sampai pengguna menekan
  "Buat summary" di web. API v1 tidak punya rute untuk meminta summary. Panduan pengembang menyarankan pengguna aplikasi
  lain menyalakan pengaturan itu (`docs/INTEGRASI-API.md` bagian 6).
- **Isi intisari** sama dengan yang dilihat pengguna: nama pembicara diterapkan, dan mind map memakai suntingan
  pengguna bila ada, selain itu mind map susunan AI. Versi Team Brain hanya untuk Collective Brain yang memuat rekaman
  itu dan sudah punya summary versinya.
- **Jatah:** batas rekaman per hari milik aplikasi (`api_clients.daily_recording_limit`, untuk semua penggunanya)
  diambil lewat fungsi `api_client_take_quota`: penghitung harian `api_client_usage` yang atomik dan tidak berkurang
  saat rekaman dihapus (perbaikan release-gate, migrasi `0044`). Jatah pengguna diambil lebih dulu; bila jatah aplikasi
  habis, transaksinya batal sehingga jatah pengguna ikut kembali. Jatah harian pengguna dan batas 5 jam audio tetap
  berlaku. Pembatasan laju per detik belum dibuat; jatah harian yang menjadi pengaman biaya selama fase testing.
- **Galat:** RFC 9457 (`application/problem+json`) dengan `code` yang stabil, misalnya `invalid_token` (401),
  `insufficient_scope` (403), `not_found` (404), `quota_exceeded` (429).
- **Kolom baru di `recordings`:** `client_id` (aplikasi pembuat, `null` untuk rekaman dari web) dan `client_request_id`
  (kunci idempoten, unik per aplikasi dan pemilik; percobaan serentak menunggu lewat kunci transaksi). Label sumber
  aplikasi tampil di halaman rekaman.
- **Perbaikan release-gate 24 Desember 2026 (migrasi `0044`–`0045`):** scope token diiriskan dengan scope aplikasi saat
  ini (scope yang dicabut admin langsung tidak berlaku, juga setelah refresh); Cron harian menghapus kode dan token OAuth
  yang kedaluwarsa lebih dari sehari (`purge_oauth`); intisari hanya menghitung peta konsep bila mind map pembelajaran
  memakainya; kursor daftar memakai waktu sampai mikrodetik.

## 42. Tanda pemuatan di setiap klik (24 Desember 2026)

Keluhan pemilik: saat tombol atau halaman lain diklik, tidak ada tanda bahwa sesuatu sedang dimuat. Keputusan pemilik:
setiap klik harus langsung terasa ditanggapi, dan pengembangan berikutnya wajib memperhitungkannya.

- **Bilah kemajuan global** (`src/components/nav/navigation-progress.tsx`, dipasang di `src/app/layout.tsx`): garis tipis
  di atas layar yang mulai saat tautan internal diklik dan selesai saat alamat halaman berganti. Kode yang pindah halaman
  lewat `router.push` memanggil `startNavigationProgress()` lebih dulu. Tidak diumumkan ke pembaca layar, dan geraknya
  dihentikan bila pengguna meminta gerak dikurangi.
- **Kerangka halaman** (`loading.tsx`) untuk setiap halaman, bentuknya mengikuti halamannya, dengan `LoadingAnnouncement`
  untuk pembaca layar. Halaman berlogin yang belum punya kerangka sendiri memakai kerangka cadangan
  `src/app/(app)/loading.tsx`.
  - **Pengecualian:** halaman yang mengalihkan dari `page.tsx` lewat `redirect()` dan tidak dilindungi layout di
    atasnya (saat ini `/oauth/authorize` dan `/undangan/[token]`) tidak boleh punya `loading.tsx` sendiri. Batas pemuatan
    mengubah pengalihan HTTP 307 menjadi halaman 200 yang mengalihkan lewat browser. Untuk OAuth, pengalihan ke
    aplikasi lain harus lewat HTTP. Halaman seperti ini cukup memakai bilah kemajuan. Tes Playwright memeriksa status
    307-nya.
  - Tautan unduhan memakai atribut `download`. Bilah juga mengabaikan alamat `/api/`, karena alamat halaman tidak
    berganti. Perpindahan yang dibatalkan (Batal di konfirmasi "Tetap pindah?") memanggil
    `cancelNavigationProgress()`.
- **Tombol yang menunggu server** menampilkan `Spinner` dan dinonaktifkan selama menunggu; tautan bergaya tombol memakai
  `LinkPending`.
- **Bagian halaman yang dimuat terpisah** memakai `Suspense` dengan kerangka (`Skeleton`), seperti daftar di Beranda.


## 43. Glosarium untuk Deepgram dan rekap Team Brain yang lebih tajam (25 Desember 2026)

Latar: uji swarm 24 Desember 2026 (5 akun uji, 1 Team Brain, 15 rekaman sintetis tentang desa fiktif). Hasilnya:
- summary per rekaman rata-rata 3,3/5, dengan 62% fakta kunci tertangkap;
- rekap Team Brain 3/5: angkanya akurat, tetapi sintesisnya dangkal;
- salah dengar nama terbawa ke semua lapisan ("Kerajaan" untuk dusun Krajan).

Pemilik menyetujui rekomendasi berikut (25 Desember 2026). DeepSeek boleh dipakai lebih banyak untuk mutu (bagian 37).

**Deepgram dan glosarium**
- **Keyterm:** istilah glosarium (brain rekaman dan Main Brain pemilik, yang sama dengan petunjuk Whisper) dikirim ke
  Deepgram nova-3 sebagai parameter `keyterm`.
  - Paling banyak 50 istilah, dengan total di bawah batas 500 token Deepgram (diperkirakan dari panjang teks).
  - Uji 25 Desember pada satu rekaman: "Krajan" dari 0 menjadi 9 kali benar, dan "Kerajaan" dari 12 menjadi 3.
  - **Dimatikan setelah uji swarm 2 (25 Desember 2026, keputusan pemilik):** di audio yang kurang jelas Deepgram
    menyisipkan istilah glosarium di tempat kata lain ("QRIS" untuk "kilo", "Ngemplak" untuk "blok", "Bu Endang
    Sulastri" untuk "BUMDes"). Sisipan itu ikut ke summary, dan halusinasi naik dari 22 ke 39. Kini glosarium tidak
    dikirim ke Deepgram; kemampuannya tetap ada di `DeepgramTranscriber` (opsi `keyterms`, bawaan mati). Whisper tetap
    memakai glosarium sebagai `initial_prompt`, dan ejaan baku dijaga oleh kamus di prompt AI.
- **Kamus di prompt AI:** transkrip tidak diubah otomatis, tetapi istilah beserta ejaan lain dan artinya ikut ke prompt
  ekstraksi, summary, ringkasan pembicara, pemeriksaan mutu, dan rekap brain. AI menulis bentuk baku istilah itu, dan
  transkrip asli tetap utuh sebagai bukti.
- **Angka desimal:** Deepgram menulis "sembilan koma dua" sebagai "92", baik `smart_format` aktif maupun nonaktif, dan
  `numerals` tidak tersedia untuk bahasa Indonesia (diuji 25 Desember). Penanganannya di prompt:
  - angka yang tidak masuk akal di konteksnya ditulis dengan tanda, misalnya "92 kg (kemungkinan 9,2 kg)";
  - angka tidak boleh diubah diam-diam.
- **Cadangan Whisper:** bila Deepgram menolak karena akun (401, 402, atau 403), potongan rekaman ditranskripsi Whisper
  tanpa pemisahan pembicara.
  - Kolom `transcriber` rekaman dicatat sebagai Whisper, dan halaman rekaman memberi tanda "tanpa pemisahan pembicara".
  - Galatnya dicatat di log tanpa isi rekaman.
  - Rekaman berlayout satu aliran (`stream`) tetap butuh Deepgram dan gagal dengan pesan yang jelas.
- **Usulan nama pembicara:** ringkasan pembicara mengisi `nama` bila orang itu menyebut namanya sendiri ("saya Bu
  Sumini").
  - Usulan disimpan di `summary` pembicara, bukan di kolom `name`, jadi tidak perlu migrasi.
  - Halaman menampilkannya sebagai usulan yang bisa dipakai atau diganti. Nama dari pengguna tetap diutamakan.

**Rekap Team Brain (dan semua summary brain)**
- **Bahan lebih kaya:** per rekaman ikut jenis sesi, isi tiap topik (bukan hanya judulnya), tindak lanjut lengkap, dan
  pokok tiap pembicara, ditambah kamus glosarium brain.
- **Tiga langkah, masing-masing satu langkah Workflow:**
  1. *Analisis* dengan `deepseek-reasoner` (mode berpikir, teks bebas, tanpa JSON). Isinya:
     - tabel fakta per tema beserta nomor rekaman;
     - hubungan sebab-akibat antartema yang dikatakan di bahan;
     - angka, tanggal, atau keputusan yang berbeda antarrekaman;
     - daftar rekaman yang belum terwakili.

     Bila langkah ini gagal, rekap tetap disusun tanpa analisis.
  2. *Penulisan* dengan `deepseek-chat` (JSON) dari bahan dan hasil analisis.
  3. *Pemeriksaan* dengan `deepseek-chat`: setiap angka dan nama dicocokkan dengan bahan, dan setiap rekaman harus
     terwakili. Bila ada masalah, rekap ditulis ulang sekali dengan daftar masalahnya.

  Jumlahnya 3–4 panggilan DeepSeek, tetapi tetap dihitung 1 jatah AI pengguna.

  **Penyesuaian setelah uji swarm 2 (25 Desember 2026):**
  - analisis dengan `max_tokens` 16.000 selalu kosong, karena token berpikir menghabiskan seluruh jatahnya. Kini
    32.000;
  - keluaran `deepseek-chat` paling banyak 8K token. Tulis ulang yang lebih panjang terpotong, lalu dijawab cadangan
    Workers AI dengan isi yang jauh lebih sedikit. Karena itu prompt kini memberi batas panjang (sekitar 2.000 kata)
    dan hasil tulis ulang hanya dipakai bila tidak mengosongkan tema, poin kunci, tindak lanjut, atau peta draf dan
    tidak mengurangi rekaman yang dirujuk; selain itu draf yang dipakai. Perbedaan boleh menjadi kosong, karena tulis
    ulang wajib menghapus butir yang keliru (keterkaitan sempat ikut dibolehkan, lalu dikembalikan setelah uji 3);
  - galat langkah brain di log kini memuat pesannya (nama model dan status saja, tanpa isi rekaman).

  **Penyesuaian sebelum uji swarm 3 (25 Desember 2026, disetujui pemilik):**
  - `perbedaan` hanya untuk dua rekaman yang menyebut hal yang sama dengan angka, tanggal, atau keputusan yang
    berlainan, dan kedua versinya wajib ditulis beserta nomor rekamannya. Rincian tambahan di satu rekaman, salah
    dengar, atau hal yang hanya disebut satu rekaman bukan perbedaan. Lebih baik kosong daripada mengarang. Butir
    perbedaan yang merujuk kurang dari dua rekaman dibuang saat dirapikan;
  - **setelah uji 3 (28 Desember 2026):** 3 dari 5 butir perbedaan masih keliru. Karena itu butir perbedaan juga
    dibuang otomatis bila dua angkanya hanya berbeda karena koma atau titik yang hilang ("1,12 miliar" dan "112
    miliar"), karena itu tanda salah dengar, bukan perbedaan. Prompt tulis dan periksa juga menyebut bahwa angka yang
    sama di kedua versi bukan perbedaan;
  - **jawaban terpotong (28 Desember 2026, disetujui pemilik):** saat rekap uji 3 disusun ulang, JSON `deepseek-chat`
    terpotong di batas 8K token (26.970 karakter) walau prompt meminta sekitar 2.000 kata, sehingga rekap ditulis
    cadangan Workers AI. Analisis reasoner juga sekali melewati batas waktu 300 detik. Perbaikannya:
    - `DeepSeekJsonGenerator` mengenali jawaban terpotong (`finish_reason` = `length`) sebagai galat tersendiri;
    - `FallbackJsonGenerator` lalu meminta DeepSeek sekali lagi dengan instruksi tambahan untuk menulis jauh lebih
      ringkas, dan baru beralih ke cadangan bila percobaan kedua juga gagal. Ini berlaku untuk semua pekerjaan teks;
    - batas panjang rekap brain menjadi sekitar 1.500 kata: penjelasan tema 2 sampai 4 kalimat, poin kunci paling
      banyak 10, dan tindak lanjut paling banyak 10;
    - batas waktu panggilan reasoner menjadi 15 menit (langkah Workflow `analisis` berbatas 30 menit);
    - hasil uji: semua langkah dijawab DeepSeek, tetapi tulis ulang mengosongkan seluruh keterkaitan yang benar di
      draf. Karena itu hanya `perbedaan` yang boleh menjadi kosong saat tulis ulang; keterkaitan kembali wajib tetap
      terisi seperti tema, poin kunci, dan tindak lanjut;
  - **perbedaan dari draf (28 Desember 2026, disetujui pemilik):** saat disusun ulang, tulis ulang menghapus semua
    butir perbedaan, termasuk perbedaan tanggal Musdes yang nyata. Kini bagian perbedaan yang disimpan selalu diambil
    dari draf, lalu butir yang ditandai pemeriksa (bagian `perbedaan`, kutipannya cocok dengan teks butir) dibuang
    oleh kode (`settleDifferences`). Perbedaan versi tulis ulang tidak dipakai. Aturan ini juga berlaku bila tulis
    ulang gagal atau ditolak penjaga isi;
    hasil uji 28 Desember: keterkaitan kembali (6 butir, rantai air bersih → stunting dan sampah → irigasi
    tertangkap), draf memuat 2 perbedaan dan keduanya ditandai pemeriksa sehingga bagian perbedaan kosong; tulis ulang
    dua kali ditolak `keepsDraftContent`. Log `perbedaan summary brain` mencatat jumlah draf, ditandai, dan disimpan;
    pengecekan penanda (susun ulang berikutnya, isi dicatat sementara di log lokal): draf memuat 4 perbedaan, pemeriksa
    benar menandai 2 yang bukan perbedaan (keripik telur dan tas anyaman; pengalihan anggaran dan biaya TPS3R). Yang
    disimpan: tanggal Musdes 15 dan 28 Januari (perbedaan nyata) serta harga gelas plastik bank sampah dan pengepul
    (dua pembeli berbeda, jadi perbandingan, bukan pertentangan; luput dari pemeriksa);
  - pemeriksaan kini juga memeriksa setiap butir `perbedaan` dan `keterkaitan` terhadap bahan;
  - tulis ulang wajib menghapus atau membetulkan setiap butir yang disebut pemeriksa, tidak boleh mempertahankannya;
  - analisis diminta mencari rantai sebab-akibat antara tema yang dibahas di rekaman berbeda (mis. hasil satu program
    dipakai program lain).
- **Bagian baru di rekap brain:**
  - `keterkaitan`: hubungan antartema, misalnya sampah plastik → sedimen irigasi → panen;
  - `perbedaan`: hal yang dikatakan berbeda antarrekaman, beserta rekaman terbarunya.

  Keduanya opsional di skema, supaya rekap lama tetap terbaca, dan tampil sebagai dua bagian di halaman brain.
- **Pemeriksaan mutu versi brain per rekaman:** summary versi brain (termasuk versi Team) kini melewati tahap 7, sama
  seperti versi Main Brain, sehingga kolom `quality` terisi.

Selesai jika: rekaman swarm diproses ulang dan rekap Team Brain disusun ulang, lalu dinilai subagent dengan kriteria
yang sama. Hasilnya harus lebih baik dalam hal salah dengar nama, cakupan fakta, dan sintesis lintas rekaman.


## 44. Rekap brain bertab dan poin kunci yang lebih rapi (28 Desember 2026)

Latar: di rekap Team Brain, chip "Rekaman N" pada poin kunci menumpuk menjadi kolom kotak tinggi di kanan dan
menyempitkan teksnya. Selain itu semua bagian rekap tampil memanjang dalam satu halaman. Pemilik menyetujui
rekomendasi berikut (28 Desember 2026):

- **Poin kunci bernomor:** butir diberi nomor, karena urutannya dari yang terpenting. Teks memakai lebar penuh, dan
  chip rekaman sumbernya menjadi kecil dalam satu baris di bawah teks. Daftar bersumber lain (keterkaitan,
  perbedaan, tindak lanjut) memakai tata letak chip yang sama supaya seragam.
- **Lima tab**, memakai bilah tab yang sama dengan halaman rekaman (bagian 40). Inti tetap di atas, di luar tab:
  1. Poin Kunci;
  2. Ringkasan (tema);
  3. Keterkaitan & Perbedaan;
  4. Tindak Lanjut;
  5. Peta Pengetahuan.
- **Tab awal** Poin Kunci. Tab terpilih ditulis ke alamat (`?bagian=`) seperti halaman rekaman, sehingga tautan dan
  muat ulang membuka tab yang sama.
- **Tanpa pengaturan tab:** semua tab selalu tampil; tab yang isinya kosong tidak ditampilkan.
- **Cakupan:** semua rekap brain (Main, Private, dan Team), karena memakai satu komponen.
