# Release Report — Soedirman-Talx

- **Tanggal:** 27 November 2026 (release-gate bagian 35)
- **Commit yang direview:** `3d86282` (branch `fase-1`)
- **Cakupan:** bagian 35, mind map dan peta konsep yang bisa disunting, potongan 1–5 (`c296be9..3d86282`):
  - tabel `map_edits` dan `map_edit_versions` (migrasi `0031`);
  - kunci dan simpan dengan `version`;
  - editor mind map dan peta konsep;
  - link berbagi yang menampilkan suntingan (migrasi `0032`);
  - unduh PNG/PDF;
  - "Ada versi AI baru", dan peta brain dari suntingan.
- **Release-gate sebelumnya** (bagian 34 persiapan, 29, 30, dan Fase 5 bagian 4; commit `c296be9`): GO dengan catatan, 4
  MEDIUM dan 11 LOW. Isi laporan itu ada di git (`git show c296be9:docs/RELEASE_REPORT.md`), dan perbaikannya juga
  masih menunggu keputusan pemilik.

## Vonis: NO-GO

- Tahap 1 lulus.
- Ada **1 HIGH**: "Selesai menyunting" bisa membuang suntingan terakhir.
- Ada 8 MEDIUM dan 10 LOW.
- Belum ada yang diperbaiki. Perbaikan menunggu persetujuan pemilik.
- Catatan: kode bagian 35 hanya ada di `fase-1`. Migrasi `0031` dan `0032` sudah berjalan di database bersama, tetapi
  hanya menambah, jadi produksi tidak terpengaruh.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 301 tes, 135 dilewati (tes DB) |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 16 berkas, 134 tes |
| `npx playwright test` | Lulus: 14 tes |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical (sama dengan sebelumnya) |
| File rahasia ter-track git | Tidak ada; yang ter-track hanya `.env.example` |

## Tahap 2 — Temuan

### CRITICAL

Tidak ada.

### HIGH

1. **"Selesai menyunting" menutup editor walaupun perubahan terakhir belum tersimpan** (react-reviewer;
   typescript-reviewer menilainya MEDIUM)
   - Lokasi: `src/components/recordings/map-edit-session.tsx` (`finish`).
   - Dampak: `save()` kembali tanpa menyimpan dalam tiga keadaan: simpan otomatis masih berjalan, ada teks kosong, atau
     jaringan gagal. `finish()` tetap melepas kunci dan menutup dialog, sehingga suntingan terakhir hilang tanpa
     peringatan.
   - Saran:
     - tunggu simpan yang sedang berjalan;
     - ulangi sampai tersimpan;
     - jangan tutup bila gagal atau terblokir. Tampilkan pesan, atau minta konfirmasi untuk membuang perubahan.

### MEDIUM

1. **Simpan otomatis mencoba ulang tanpa batas setelah galat** (code-reviewer, typescript-reviewer, react-reviewer)
   - Lokasi: `map-edit-session.tsx` (efek simpan otomatis dengan `status` di dependensinya).
   - Dampak: setelah galat jaringan, 500, atau 400, permintaan diulang tiap 1,5 detik tanpa henti.
   - Kasus 400 bisa dipicu pengguna biasa. Editor tidak membatasi kedalaman pohon (maksimal 6) dan jumlah simpul
     (maksimal 500), padahal server menolak dokumen yang melampauinya.
   - Saran:
     - keluarkan `status` dari dependensi;
     - beri jeda yang makin panjang, atau berhenti sampai ada suntingan baru;
     - cek batas `MAX_*` di `blocker` dan di operasi pohon.
2. **Suntingan versi tim masih terbaca setelah rekaman dikeluarkan dari Collective Brain** (database-reviewer,
   security-reviewer)
   - Lokasi: kebijakan `map_edits_read` dan `map_edit_versions_read` (migrasi `0031`), subkueri `edits` di
     `open_share_link` (migrasi `0032`), dan fungsi `remove_recording_from_brain` (migrasi `0030`).
   - Dampak:
     - anggota tim masih bisa membaca peta dan riwayatnya lewat rute peta;
     - link versi tim yang masih hidup tetap menampilkan suntingan.
     Penyebabnya, fungsi penarikan menghapus summary dan link versi tim, tetapi tidak menghapus `map_edits`.
   - Saran (satu migrasi baru `0033`):
     - `remove_recording_from_brain` ikut menghapus `map_edits` versi brain itu, kecuali Main Brain;
     - tambahkan `recording_in_brain` di kebijakan baca bagian Collective;
     - tambah tes regresi.
3. **Interval perpanjangan kunci tanpa `try/catch`, dan cabang tanpa aktivitas menutup sesi walau simpan gagal**
   (typescript-reviewer)
   - Lokasi: `map-edit-session.tsx`.
4. **Ctrl/Cmd+Z dan Y diambil alih di seluruh jendela, termasuk di kolom teks** (react-reviewer)
   - Dampak: urungkan bawaan kolom tidak berjalan.
   - Setiap ketikan juga menjadi satu entri riwayat, jadi satu Ctrl+Z hanya mengurungkan satu huruf.
5. **Respons JSON di klien dicast tanpa validasi** (typescript-reviewer)
   - Lokasi: `map-edit-session.tsx`, `ai-version-notice.tsx`.
   - Dampak: bentuk respons yang tak terduga bisa merusak `version` dan membuat semua simpan berikutnya ditolak.
6. **Kanvas peta konsep tidak bisa digeser dengan papan ketik** (react-reviewer, aksesibilitas)
   - Saran: tombol panah pada simpul terfokus, atau jelaskan bahwa mode Daftar adalah alternatifnya.
7. **Setiap ketikan merender ulang seluruh daftar editor** (react-reviewer)
   - Dampak: terasa berat di mind map besar dan di HP.
   - Saran: baris dibungkus `memo`, dan ketikan beruntun digabung ke satu entri riwayat.
8. **Halaman rekaman memuat suntingan yang tidak ditampilkan** (performance-optimizer; dikoreksi saat penggabungan)
   - Saat pemilik membuka versi tim, suntingan versi dasar ikut dimuat (2 kueri Neon mubazir).
   - Dokumen penuh juga dibaca walau `edited_at` kosong.
   - Peninjau menyebut kueri yang identik. Itu tidak tepat, karena `selectedBrain` tidak pernah Main Brain. Yang
     benar, kueri itu mubazir.

### LOW

1. **"Kembalikan ke versi AI" lalu simpan membuat peta brain tidak lagi memakai konsep ekstraksi rekaman itu**
   (code-reviewer).
2. **Galat CHECK ukuran dokumen di database (23514) menjadi 500, bukan "isi tidak sah"** (database-reviewer).
3. **FK `edited_by`, `locked_by`, `saved_by` tidak berindeks** (database-reviewer).
4. **Celah tes** (database-reviewer): batas ukuran, `set null`, pengambilalihan oleh editor non-pemilik, dan baca
   setelah dikeluarkan dari brain.
5. **Isian "Menit rekaman" tidak ikut berubah setelah urungkan atau pulihkan** (react-reviewer).
6. **`restore` memakai `apply` dari closure lama setelah `await`** (react-reviewer).
7. **Konfirmasi memakai `window.confirm`** (react-reviewer).
8. **Cast `as MindMapDoc` / `as ConceptDoc` menutupi union, dan `getContext("2d")!` tanpa pemeriksaan null**
   (typescript-reviewer).
9. **Konversi dokumen dan hash AI di server per render** (performance-optimizer): pantau CPU untuk rekaman besar.
10. **Nama yang diketik sendiri tidak disamarkan di link anonim, dan link selalu menampilkan suntingan terbaru**
    (security-reviewer). Keduanya sesuai rancangan dan sudah dijelaskan di modal Bagikan.

### Diverifikasi aman

- **Kunci dan simpan:**
  - `for update`, `insert … on conflict do nothing`, dan baca ulang di READ COMMITTED;
  - simpan atomik dengan syarat kunci, kedaluwarsa, dan `version`;
  - pengambilalihan menaikkan `version`, jadi tidak ada simpan yang hilang diam-diam di server.
- **Hak akses:**
  - suntingan versi pribadi tidak terbaca anggota tim, tidak masuk link versi tim, dan tidak masuk peta Collective
    Brain (aturan 7);
  - viewer dan orang luar tidak bisa menulis atau mengambil kunci;
  - pengambilalihan hanya pemilik Collective Brain.
- **Link anonim:**
  - nama pembicara asli hanya dipakai server untuk menyamarkan;
  - nama penyunting tidak tampil;
  - fungsi `SECURITY DEFINER` memakai `search_path` terkunci.
- **Ukuran dibatasi tiga lapis:** isi permintaan 400 KB, skema Zod, dan CHECK di database. Riwayat dipangkas ke 10.
- **XSS:** teks di-escape oleh React, dan SVG ekspor hanya digambar sebagai gambar.
- **Operasi pohon:**
  - tidak bisa membuat siklus;
  - indent dan outdent tidak menghilangkan simpul;
  - validasi Zod berjalan sebelum simpan dan sesudah baca.
- **Biaya:** tidak ada panggilan AI baru, dan pengambilan bahan peta brain hanya menambah satu kueri.

## Langkah berikutnya

1. Pemilik memutuskan perbaikan. Disarankan sebelum merge bagian 35:
   - HIGH 1 dan MEDIUM 1, 3, 4, 5 (semuanya di `map-edit-session.tsx`);
   - MEDIUM 2 (migrasi `0033`).
2. Release-gate ulang setelah perbaikan.
3. Bagian 34, 29, 30, dan Fase 5 bagian 4 (release-gate sebelumnya: GO dengan catatan) bisa di-merge lebih dulu.
   Bagian 35 bisa ikut atau menyusul. Bila ingin merge tanpa bagian 35, perlu cara memisahkannya, mis. merge sampai
   commit `c296be9` saja. Semua merge menunggu izin pemilik.
