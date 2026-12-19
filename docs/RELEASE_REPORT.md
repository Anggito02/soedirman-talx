# Release Report — Soedirman-Talx

- **Tanggal:** 19 Desember 2026
- **Cakupan:** bagian 39 paket A sampai D (commit `08ac418` di `fase-1`): batas harian, header keamanan, efisiensi
  database, kerapian, dan pemecahan berkas besar. Dibandingkan dengan `3b071e3` (produksi).
- **Vonis:** **GO dengan catatan** (0 CRITICAL, 0 HIGH, 3 MEDIUM, 14 LOW)

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 327 tes (148 tes DB dilewati di sini) |
| `npm run build` | Lulus ("Build complete") |
| `npm run test:db` | Lulus: 148 tes (17 berkas) |
| `npx playwright test` | Lulus: 14 tes |
| `npm audit --omit=dev` | 0 critical, 0 high, 14 moderate |
| `git ls-files` rahasia | Bersih (hanya `.env.example`) |

Uji browser di server lokal dengan akun pemilik (tanpa menulis data): Beranda, Rekam, Upload, Pengaturan, halaman
rekaman, Kelola Link, brain, dan undangan tampil. Perekam diuji dengan suara buatan dan server tiruan: kuota ditolak,
rekam, jeda, lanjut, selesai, gagal unggah, dan unggah ulang.

**Belum diuji:** audio di lokal (berkasnya ada di R2 produksi), pemrosesan rekaman sungguhan lewat workflow yang sudah
dipecah (memakai jatah AI), CI di GitHub (baru berjalan setelah push), dan laporan CSP di build produksi.

Migrasi `0038` (tabel `daily_usage`, 7 indeks, hapus `concepts_embedding_idx`) **sudah berlaku di database produksi
bersama**. Kode produksi lama tetap berjalan.

## Tahap 2 — Review

| Agent | Vonis |
|---|---|
| code-reviewer | 1 LOW; tidak ada regresi workflow, rute, atau kuota |
| security-reviewer | 1 MEDIUM, 4 LOW |
| performance-optimizer | 1 MEDIUM (lama), 4 LOW |
| typescript-reviewer | 1 MEDIUM, 2 LOW |
| react-reviewer | AMAN (3 LOW); perilaku perekam setara versi lama |
| database-reviewer | 1 MEDIUM (sama dengan security-reviewer), 4 LOW |

Temuan yang sama digabung. Satu temuan security-reviewer gugur setelah dicek: `withAiQuota` mengembalikan jatah saat
gagal, tetapi keempat rute pemakainya hanya memulai proses di belakang dan tidak memanggil AI di permintaan itu.

## Temuan

### MEDIUM

1. **Batas 5 jam audio per hari bisa terlewati** (baru) — `src/lib/quota/store.ts:18-24`
   - Audio baru dihitung setelah ditranskripsi, dan hanya diperiksa saat rekaman dibuat. Pengguna bisa membuat 10
     rekaman dulu lalu mengisi masing-masing sampai 4 jam: paling buruk 40 jam sehari.
   - Saran: periksa lagi jumlah audio hari ini di awal transkripsi, atau hitung juga durasi rekaman yang belum selesai
     diproses saat membuat rekaman baru.
2. **Baris database yang bentuknya salah tampil sebagai "tidak ditemukan"** (sebagian baru) —
   `src/lib/recordings/store.ts:139,151`, `src/lib/pipeline/brain-store.ts:213`, `src/lib/brains/versions.ts:103`,
   `src/lib/brains/queries.ts`
   - `safeParse(rows[0]).data ?? null` menyembunyikan galat kode; penyebabnya jadi sulit dilacak.
   - Saran: `null` hanya bila tidak ada baris; baris yang gagal skema melempar galat.
3. **Transkrip 3 jam dirender utuh, satu komponen klien per segmen** (lama) —
   `src/components/recordings/transcript-section.tsx`
   - Ribuan segmen ikut dimuat walau transkripnya tertutup, sehingga halaman berat di HP.
   - Saran: muat transkrip saat dibuka. Ini pekerjaan tersendiri.

### LOW

Baru:
1. Jatah AI tetap terpakai bila "bagian khusus" ditolak karena sedang disusun atau belum ada bahan —
   `src/app/api/recordings/[id]/format/route.ts:53-60`.
2. Jatah yang dikembalikan lewat tengah malam tidak kembali ke hari asalnya — `src/lib/quota/store.ts`.
3. Policy `daily_usage` mengizinkan pemilik mengubah hitungannya sendiri. Tidak ada jalur aplikasi ke sana.
4. Tidak ada tes `insertRecording` yang menolak rekaman ke-11.
5. Jatah AI membuka satu koneksi WebSocket tambahan per permintaan.
6. Bila `session.stop()` gagal, perekam macet di "menyimpan". Saat ini tidak bisa terjadi.
7. Mengganti bahasa saat merekam: pesan galat setelah batas durasi memakai bahasa lama.

Lama:
8. Rute JSON tidak memeriksa `Origin`; perlindungan CSRF bergantung pada cookie `SameSite` — `src/lib/api/route.ts`.
9. Log keluaran AI yang tidak sesuai di `src/lib/ai/workers-ai.ts:274` bisa memuat potongan balasan model. DeepSeek
   sudah aman.
10. Aliran audio tidak dibatalkan bila Deepgram menolak lebih dulu — `src/lib/pipeline/stages/transcribe.ts`.
11. Wake lock lama bisa tertimpa tanpa dilepas — `src/components/recordings/use-wake-lock.ts`.
12. Langkah "potong-bagian" dan "baca-ekstraksi" ikut berjalan di instance transkripsi yang tidak memakainya.
13. `loadPipelineState` memindai semua segmen rekaman di setiap instance.
14. Empat transkripsi paralel menulis kemajuan ke baris `recordings` yang sama.

## Langkah berikutnya

1. Pemilik memutuskan temuan mana yang diperbaiki sebelum merge. Rekomendasi: MEDIUM 1, MEDIUM 2, dan LOW 1, karena
   ketiganya kecil dan menyangkut kode baru. MEDIUM 3 dikerjakan terpisah.
2. Setelah itu merge ke `main` (fast-forward), lalu uji satu rekaman pendek di produksi.
