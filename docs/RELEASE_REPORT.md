# Laporan Release Gate

- **Tanggal:** 23 November 2026 (sebelum merge pencarian di dalam brain ke `main`)
- **Commit:** `04ee57c` (cabang `fase-1`); `main` di `d26c8b7`.
- **Cakupan:** `b4f65fb..04ee57c`, yang belum pernah diperiksa gate: perbaikan MEDIUM gate sebelumnya (migrasi 0021,
  pengaman sesi, saran koneksi atomik, skema AI per butir), halaman depan yang langsung ke beranda, gaya bahasa
  antarmuka yang lebih santai, dan pencarian di dalam brain (migrasi 0022).

## Vonis: GO dengan catatan

Tahap 1 lulus. Tahap 2 (enam pemeriksa) tanpa CRITICAL atau HIGH. Pemeriksa kode memastikan keenam perbaikan MEDIUM
gate sebelumnya sudah benar. Pemeriksa keamanan: hanya LOW; pencarian aman dari injeksi dan dibatasi RLS.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus, 106 tes |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | 90 dari 91 lulus pada jalan pertama. Yang gagal (`rls.test.ts`, "membuat workspace atas nama orang lain") menerima galat tanpa pesan, tanda gangguan jaringan ke Neon; berkas itu tidak berubah, dan saat diulang dua kali lulus 25/25. |
| `npx playwright test` | Lulus, 8 tes, pada dev server yang sudah dihangatkan |
| `npm audit --omit=dev` | 13 moderate, tanpa high/critical (tetap sama) |
| `git ls-files` file rahasia | Hanya `.env.example` |

## Tahap 2 — Temuan

Pemeriksa: security-reviewer (2 LOW), code-reviewer (1 LOW), database-reviewer, typescript-reviewer, react-reviewer,
performance-optimizer.

### MEDIUM

1. **Pilihan brain di halaman rekaman tidak dibersihkan setelah berhasil** —
   `src/components/brains/recording-brains.tsx`. Entri `chosen` terus menimpa data server, jadi perubahan dari tempat
   lain (saran koneksi diterima, tab lain) tidak tampil sampai halaman dimuat ulang. Saran: hapus entri saat data server
   sudah sama dengan pilihan.
2. **Peringkat pencarian menghitung ulang `to_tsvector` untuk setiap baris yang cocok** — `src/lib/search/brain-search.ts`.
   Kata umum di brain besar (30 rekaman x 3.000 segmen) bisa mencocoki puluhan ribu baris. Saran: kolom `tsvector`
   tersimpan, atau batasi kandidat sebelum diberi peringkat.
3. **Awalan dua huruf membuat pencarian terlalu lebar** — `src/lib/search/query.ts`. "di" atau "me" diperluas ke banyak
   kata. Saran: awalan minimal 3 huruf (kata 2 huruf dicari utuh).
4. **Tes regresi pemangkasan konsep terbatas belum ada** — `tests/db/collective.test.ts`, migrasi 0021. Belum dibuktikan
   bahwa konsep yatim lain di brain yang sama tidak ikut terhapus.
5. **Tidak ada tes bahwa indeks GIN pencarian benar-benar dipakai** — `tests/db/search.test.ts`.
6. **Penanda sorotan memakai karakter tak terlihat U+2063 yang ditulis mentah** — `src/lib/search/query.ts`. Mudah rusak
   saat sunting. Saran: tulis sebagai escape `⁣`.

### LOW

- Jalur formulir terima undangan tanpa pemeriksaan `Origin`/`Sec-Fetch-Site`. Hanya bisa memaksa bergabung bila penyerang
  punya token sah dan cookie sesi tidak `SameSite=Lax`.
- Penanda `segar=1` bisa dipasang sendiri di alamat; akibatnya paling jauh diminta masuk ulang.
- Rute pencarian tanpa try/catch (galat DB jadi 500 mentah); potong 200 karakter memakai UTF-16; regex kata tanpa `\p{M}`.
- Pencarian konsep dan judul tanpa indeks (dibatasi per brain, murah sekarang); migrasi 0022 tanpa `CONCURRENTLY`.
- Tes kasus positif `can_enrich_recording` dan `forgetOwnEmbedding` belum ada.
- Pengguliran ke segmen bisa sedikit meleset pada transkrip sangat panjang (`content-visibility`); segmen yang disorot
  belum diberi `aria-current`.

## Langkah berikutnya

1. Merge `fase-1` ke `main` (pencarian ke produksi).
2. Perbaiki MEDIUM 1, 3, dan 6 (kecil), lalu 2, 4, dan 5.
3. Untuk menutup Fase 3: nilai relevansi saran koneksi pada rekaman yang benar bertopik sama, lalu release-gate penutup.
