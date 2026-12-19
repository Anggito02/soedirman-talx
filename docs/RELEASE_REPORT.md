# Release Report — Soedirman-Talx

- **Tanggal:** 19 Desember 2026, diperiksa ulang 20 Desember 2026 setelah perbaikan
- **Cakupan:** bagian 39 paket A sampai D (commit `08ac418` di `fase-1`) dan perbaikan MEDIUM 1, MEDIUM 2, serta LOW 1: batas harian, header keamanan, efisiensi
  database, kerapian, dan pemecahan berkas besar. Dibandingkan dengan `3b071e3` (produksi).
- **Vonis:** **GO dengan catatan** (0 CRITICAL, 0 HIGH, 2 MEDIUM, 16 LOW)

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 329 tes (149 tes DB dilewati di sini) |
| `npm run build` | Lulus ("Build complete") |
| `npm run test:db` | Lulus: 149 tes (17 berkas) |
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

## Perbaikan 20 Desember 2026

Disetujui pemilik, lalu diperiksa ulang oleh code-reviewer (AMAN) dan security-reviewer (1 MEDIUM, 3 LOW). Semua
pemeriksaan tahap 1 dijalankan lagi.

- **Batas 5 jam audio** diperiksa lagi tepat sebelum transkripsi, dengan kunci per pengguna. Rekaman lain yang sedang
  ditranskripsi ikut dihitung. Tes database: dari 4 rekaman 4 jam yang mulai bersamaan, hanya 2 yang jalan.
- **Baris database yang bentuknya salah** melempar galat lewat `firstRow`, di semua tempat yang dilaporkan.
- **Jatah AI** kembali bila "bagian khusus" ditolak sebelum AI dipanggil.

## Tahap 2 — Review (19 Desember 2026)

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

1. **Batas 5 jam audio masih bisa dilewati lewat browser yang dimodifikasi** (sisa temuan lama) —
   `src/lib/quota/store.ts`
   - Rekaman yang sedang berjalan dihitung dari durasi kiriman browser. Orang yang memalsukan durasinya dan memulai
     banyak rekaman sekaligus tetap lolos, paling banyak 10 rekaman sehari. Pengguna biasa tidak terpengaruh.
   - Saran: terima untuk fase testing. Menaksir dari ukuran berkas tidak cukup: audio bitrate rendah tetap lolos, dan
     berkas WAV pengguna sah bisa tertolak. Penutup sepenuhnya: menjalankan transkripsi satu per satu per pengguna.
2. **Transkrip 3 jam dirender utuh, satu komponen klien per segmen** (lama) —
   `src/components/recordings/transcript-section.tsx`
   - Ribuan segmen ikut dimuat walau transkripnya tertutup, sehingga halaman berat di HP.
   - Saran: muat transkrip saat dibuka. Ini pekerjaan tersendiri.

### LOW

Baru:
1. Rekaman yang diproses ulang dari transkripsi dihitung lagi. Audionya memang dikirim dua kali ke layanan AI.
2. Jatah yang dikembalikan lewat tengah malam tidak kembali ke hari asalnya — `src/lib/quota/store.ts`.
3. Policy `daily_usage` mengizinkan pemilik mengubah hitungannya sendiri. Tidak ada jalur aplikasi ke sana.
4. Tidak ada tes `insertRecording` yang menolak rekaman ke-11.
5. Jatah AI membuka satu koneksi WebSocket tambahan per permintaan.
6. Bila `session.stop()` gagal, perekam macet di "menyimpan". Saat ini tidak bisa terjadi.
7. Mengganti bahasa saat merekam: pesan galat setelah batas durasi memakai bahasa lama.

8. Satu rekaman tetap boleh mulai selama yang terpakai belum 5 jam, jadi totalnya bisa sedikit di atas batas.
9. Rekaman yang tidak berubah lebih dari 45 menit dianggap macet dan tidak dihitung, walau transkripsinya bisa saja
   sedang dicoba ulang.

Lama:
10. Rute JSON tidak memeriksa `Origin`; perlindungan CSRF bergantung pada cookie `SameSite` — `src/lib/api/route.ts`.
11. Log keluaran AI yang tidak sesuai di `src/lib/ai/workers-ai.ts:274` bisa memuat potongan balasan model. DeepSeek
   sudah aman.
12. Aliran audio tidak dibatalkan bila Deepgram menolak lebih dulu — `src/lib/pipeline/stages/transcribe.ts`.
13. Wake lock lama bisa tertimpa tanpa dilepas — `src/components/recordings/use-wake-lock.ts`.
14. Langkah "potong-bagian" dan "baca-ekstraksi" ikut berjalan di instance transkripsi yang tidak memakainya.
15. `loadPipelineState` memindai semua segmen rekaman di setiap instance.
16. Empat transkripsi paralel menulis kemajuan ke baris `recordings` yang sama.

## Langkah berikutnya

1. Pemilik memutuskan merge ke `main` (fast-forward), dengan MEDIUM 1 diterima untuk fase testing.
2. Setelah merge, uji satu rekaman pendek di produksi.
3. MEDIUM 2 dikerjakan terpisah.
