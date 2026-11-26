# Release Report — Soedirman-Talx

- **Tanggal:** 27 November 2026
- **Commit yang direview:** `af8ee86` (branch `fase-1`), ditambah perbaikan tes lama di commit laporan ini
- **Cakupan:** semua perubahan sejak `main` (`fea298b..af8ee86`):
  - bagian 34 persiapan: token warna mode gelap, tes kontras, dan halaman pratinjau palet;
  - bagian 29: summary lewat tombol, status `transcribed`, pengaturan "Buat summary otomatis", migrasi `0029`;
  - bagian 30: rekaman lepas dari Main Brain, summary netral, "Susun ulang summary", migrasi `0030`;
  - Fase 5 bagian 4: membaca summary dan transkrip tanpa internet (service worker `public/sw.js`).

## Vonis: GO dengan catatan

- Tidak ada temuan CRITICAL atau HIGH.
- Ada 4 MEDIUM dan 11 LOW.
- Tahap 1 sempat gagal di satu tes database lama: `tests/db/collective.test.ts` masih mengharapkan Main Brain tidak
  bisa dikeluarkan.
  - Perilaku itu sengaja diubah bagian 30, jadi yang salah harapan tesnya, bukan kodenya.
  - Tes diperbarui: anggota lain tetap ditolak, pemilik rekaman boleh mengeluarkan, dan summary dasar tetap ada.
  - Setelah itu tahap 1 lulus.
- Temuan di bawah belum ada yang diperbaiki. Perbaikan menunggu persetujuan pemilik.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 288 tes, 125 dilewati (tes DB) |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus setelah tes lama diperbarui: 15 berkas, 124 tes |
| `npx playwright test` | Lulus: 14 tes (termasuk `e2e/offline.spec.ts` yang baru) |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical (sama dengan sebelumnya) |
| File rahasia ter-track git | Tidak ada; yang ter-track hanya `.env.example` |

## Tahap 2 — Temuan

### CRITICAL / HIGH

Tidak ada.

### MEDIUM

1. **"Susun ulang summary" bisa diulang tanpa batas lewat bolak-balik keanggotaan Main Brain** (security-reviewer)
   - Lokasi: `src/lib/recordings/summary-request.ts` (`requestResummary`), `src/app/api/recordings/[id]/summary/route.ts`.
   - Dampak: pemilik rekaman (atau skrip dengan sesinya) bisa melepas dan mencentang Main Brain berulang kali, lalu
     menyusun ulang. Setiap putaran memakai 1–2 panggilan AI dari jatah 10.000 neuron per hari yang dipakai bersama
     produksi.
   - Saran: jeda per rekaman (mis. 10 menit, pola yang sama dengan `khususCoba` di bagian 33), atau batas harian per
     pengguna.
2. **Rekaman berstatus `transcribed` atau tanpa Main Brain merusak kode produksi lama sebelum deploy**
   (database-reviewer)
   - Lokasi: migrasi `0029` sudah berjalan di database bersama.
   - Dampak:
     - skema Zod di produksi (`fea298b`) belum mengenal `transcribed`, jadi daftar atau halaman rekaman pengguna itu
       bisa gagal;
     - rekaman tanpa baris Main Brain juga belum pernah ditangani kode lama.
     Keduanya hanya terjadi bila server lokal (kode baru) membuat rekaman sebelum deploy.
   - Status: rekaman uji `transcribed` dan rekaman uji tanpa Main Brain dari pemeriksaan browser sudah dihapus. Saat
     laporan ini ditulis, tidak ada rekaman dengan status itu.
   - Saran: jangan membuat rekaman dari server lokal sampai deploy, atau segera deploy setelah disetujui.
3. **Respons JSON dicast tanpa validasi** (typescript-reviewer)
   - Lokasi: `src/components/app/summary-settings.tsx:28`.
   - Dampak: bila server membalas dengan bentuk lain, sakelar bisa menampilkan keadaan yang salah tanpa galat.
   - Saran: `safeParse` dengan Zod, lalu pakai nilai yang dikirim bila gagal.
4. **Pengambilan HTML di latar belakang oleh service worker** (performance-optimizer, MEDIUM-LOW)
   - Lokasi: `public/sw.js` (`commitPage`).
   - Dampak: halaman rekaman yang dibuka lewat klik dirender sekali lagi di server, paling sering sekali per 5 menit
     per halaman. Biayanya sekitar 28 ms CPU untuk rekaman panjang, plus unduhan HTML di jaringan seluler.
   - Saran: lewati saat `navigator.connection.saveData` aktif, dan tunda beberapa detik supaya tidak bersaing dengan
     halaman yang sedang dibuka.

### LOW

1. **Susun ulang yang gagal di tengah tidak dilanjutkan "Proses ulang"** (code-reviewer)
   - Rantai `/retry` tidak membawa `resummarize`, jadi selesai dengan summary lama.
   - Tombol "Susun ulang summary" tetap muncul lagi, jadi tidak ada data hilang.
2. **Pipeline gagal dimulai setelah status `queued`** (typescript-reviewer; `summary/route.ts`)
   - Rekaman menunggu 45 menit sampai dianggap macet.
   - Polanya sama dengan rute `finish` dan `retry` yang sudah ada.
3. **Cache offline tetap terbaca setelah sesi habis tanpa Keluar** (security-reviewer; `public/sw.js`)
   - Ini risiko di perangkat bersama.
   - Saran: dokumentasikan sebagai risiko yang diterima, atau batasi umur salinan.
4. **Salinan bisa tertulis ulang setelah Keluar** (security-reviewer; `public/sw.js` `commitPage`)
   - Terjadi bila pengambilan latar belakang selesai sesudah cache dihapus.
   - Saran: nomor generasi di service worker.
5. **Kamus Main Brain tetap dipakai transkripsi rekaman netral** (security-reviewer; `src/lib/glossary/store.ts`)
   - Ini sesuai keputusan bagian 30, tetapi menjadi pengecualian dari "netral" dan belum ditulis eksplisit.
6. **Cache offline dihapus sebelum keluar terbukti berhasil** (react-reviewer; `sign-out-button.tsx`)
   - Kompromi privasi yang wajar.
7. **Pilihan jenis sesi di panel tidak ikut berubah bila prop berubah** (react-reviewer; `summary-request.tsx`)
   - Saat ini jenis sesi hanya bisa diubah di panel itu sendiri, jadi belum berdampak.
8. **Clone respons navigasi ditahan tanpa batas waktu bila halaman tidak melapor** (performance-optimizer;
   `public/sw.js`)
9. **`prune` cache statis dipanggil pada tiap cache miss** (performance-optimizer; `public/sw.js`)
10. **Enum status tersalin di tiga tempat, dan cast `as` pada `quality`** (typescript-reviewer)
11. **Celah tes database** (database-reviewer). Belum dites:
    - menghapus rekaman tanpa baris `brain_recordings`;
    - link berbagi summary dasar tetap hidup setelah keluar dari Main Brain;
    - `context_summary` Main Brain tidak terhapus;
    - urutan pencabutan bawaan `summary_requested_at` setelah deploy.

### Diverifikasi aman

- **Hak akses:**
  - rute baru hanya untuk pemilik;
  - fungsi `remove_recording_from_brain` (`SECURITY DEFINER`, `search_path` terkunci) menolak pengguna lain untuk
    Main Brain;
  - summary netral benar-benar tanpa profil pengetahuan dan preferensi pribadi;
  - isi Main Brain tidak bocor ke Collective Brain.
- **Rantai pemrosesan:**
  - titik henti tidak memanggil AI;
  - klik ganda tidak memulai dua rantai (`UPDATE` bersyarat dan `FOR UPDATE`);
  - `resummarize` tidak berputar tanpa akhir;
  - ringkasan pembicara dan saran koneksi dilewati saat susun ulang.
- **Service worker:**
  - hanya `/beranda` dan `/rekaman/<uuid>` yang disimpan;
  - halaman masuk cache akun hanya bila penanda akunnya cocok;
  - respons yang dialihkan tidak disimpan;
  - satu akun per perangkat;
  - Keluar menghapus semuanya.
- **Database:** migrasi hanya menambah, `CREATE OR REPLACE` mempertahankan `GRANT`, dan hapus rekaman tetap
  berantai ke semua turunannya.
- **React:**
  - tidak ada rahasia di client (kunci akun berupa hash);
  - listener dibersihkan;
  - tombol berada di luar tautan kartu;
  - perekam tidak tersentuh.

## Langkah berikutnya

1. Pemilik memutuskan perbaikan 4 MEDIUM. Disarankan sebelum merge: jeda "Susun ulang summary" (MEDIUM 1) dan
   validasi Zod sakelar (MEDIUM 3).
2. Pemilik memilih palet mode gelap (bagian 34). Pemasangan palet adalah perubahan kecil yang bisa ikut merge yang
   sama.
3. Merge `fase-1` ke `main` hanya dengan izin pemilik. Sampai saat itu, jangan membuat rekaman dari server lokal
   (MEDIUM 2).
4. Setelah deploy: jalankan migrasi yang menghapus bawaan `now()` di `recordings.summary_requested_at` (bagian 29).
