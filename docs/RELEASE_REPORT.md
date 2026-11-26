# Release Report — Soedirman-Talx

- **Tanggal:** 26 November 2026 (release-gate ulang bagian 33)
- **Commit yang direview:** `3dbb89e` (branch `fase-1`)
- **Cakupan:**
  - semua perubahan sejak `main` (`3b261e4..3dbb89e`), dengan fokus pada perbaikan temuan release-gate sebelumnya
    (`77dd229..3dbb89e`);
  - PLAN bagian 33: peta konsep berawan (rekaman dan brain), mind map per jenis sesi, skor Novak di set uji;
  - migrasi `0028` dan dokumen.

## Vonis: GO dengan catatan

- Tahap 1 lulus.
- Tidak ada temuan CRITICAL atau HIGH. Dua HIGH dari release-gate sebelumnya sudah tertutup atau turun menjadi
  MEDIUM. Keempat MEDIUM sebelumnya tertutup.
- Ada **2 MEDIUM**. Satu di antaranya regresi dari perbaikan sendiri (jalur 422).
- Ada 8 LOW.
- Belum ada yang diperbaiki dari laporan ini. Perbaikan menunggu persetujuan pemilik.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 189 tes, 113 dilewati (tes DB) |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 13 berkas, 113 tes |
| `npx playwright test` | Lulus: 13 tes |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical (sama dengan sebelumnya) |
| File rahasia ter-track git | Tidak ada; yang ter-track hanya `.env.example` |

## Status temuan release-gate sebelumnya

| Temuan | Status |
|---|---|
| HIGH: penyatuan konsep brain melampaui batas 50 permintaan | **Tertutup.** `brainMaterial` membatasi 10 konsep ekstraksi per rekaman. Kasus khas sekitar 40–50 permintaan; kasus terburuk masih mungkin, tetapi tidak realistis. |
| HIGH: biaya CPU peta rekaman | **Turun menjadi MEDIUM** (lihat MEDIUM 2). Dari 295 ms menjadi 23 ms (rekaman 3 jam buatan, hangat); tata letak tidak lagi dihitung di server. |
| MEDIUM: penyusunan ulang menimpa isi lama dengan hasil kosong | **Tertutup.** Ditangani `hasMindMapMaterial` dan `keepOldContent`. |
| MEDIUM: lompat ke konsep di awan tertutup | **Tertutup.** Diuji di browser. |
| MEDIUM: render ulang per frame saat geser dan zoom | **Tertutup.** `MapContent` dan `ConceptCards` ber-memo, dengan props stabil. |
| MEDIUM: `relax` untuk awan besar | **Tertutup.** 160 putaran untuk kelompok di atas 60 konsep, dan tata letak per awan disimpan sementara. |

## Tahap 2 — Temuan

### CRITICAL / HIGH

Tidak ada.

### MEDIUM

1. **Panggilan AI berulang tanpa batas lewat jalur 422** (security-reviewer; regresi dari perbaikan)
   - Lokasi: `src/app/api/recordings/[id]/format/route.ts:72-75`.
   - Penyebab: penyusunan ulang tanpa bahan mind map melepas klaim dan mengembalikan 422. Pemilik, atau skrip dengan
     sesinya, bisa mengulangnya terus.
   - Dampak: setiap percobaan memakai jatah Workers AI 10.000 neuron per hari yang dipakai bersama produksi. Bila jatah
     habis, pemrosesan rekaman semua pengguna ikut gagal.
   - Saran: catat waktu percobaan terakhir di summary, lalu tolak percobaan ulang dalam jeda tertentu (mis. 10 menit)
     atau batasi beberapa kali per hari per rekaman.
   - **Sudah diperbaiki setelah laporan ini, atas izin pemilik:**
     - penanda waktu `khususCoba` dan jeda 10 menit;
     - jeda diperiksa di rute (galat 429) dan di klaim atomik, jadi permintaan serentak juga ditolak;
     - penanda dihapus saat penyusunan berhasil;
     - diuji dengan tes unit dan tes database. `npm run check` lulus 190 tes, test:db lulus 114 tes.
2. **Biaya CPU peta rekaman masih di atas 10 ms untuk rekaman panjang** (performance-optimizer)
   - Lokasi: `src/lib/recordings/recording-map.ts`, dipanggil di setiap render halaman rekaman.
   - Dampak:
     - rekaman nyata 53 menit memakan 28 ms pada panggilan pertama (diukur di Node lokal, belum di Workers);
     - bila Cloudflare menegakkan batas CPU 10 ms dengan ketat, halaman rekaman panjang bisa gagal dengan galat 1102.
   - Catatan: halaman hanya menghitung peta untuk versi summary yang sedang ditampilkan, jadi biayanya tidak berlipat.
   - Saran: simpan hasil peta per versi summary (dihitung sekali), atau pantau galat 1102 setelah rilis sebelum
     memutuskan.

### LOW

1. **Jalur anggota Collective Brain untuk `listExtractions` belum dites** (database-reviewer, laporan sebelumnya).
2. **Bacaan relasi tersimpan di `mergeBrainConcepts` tanpa batas** (database-reviewer, laporan sebelumnya).
3. **State peta tidak disetel ulang saat prop `map` berganti** (react-reviewer, laporan sebelumnya).
4. **Judul awan "Lain-lain" ditulis literal di salinan link** (typescript-reviewer, laporan sebelumnya).
5. **Rujukan nomor dari AI memakai `z.coerce.number()`** (typescript-reviewer, laporan sebelumnya).
6. **PageRank bisa menghasilkan NaN untuk sisi berbobot 0** (typescript-reviewer;
   `src/lib/recordings/concept-graph.ts:51`). Belum terjadi, karena semua pemanggil memakai bobot minimal 1.
7. **Kunci cache tata letak awan tidak memuat urutan rank** (typescript-reviewer dan performance-optimizer;
   `src/lib/recordings/cloud-layout.ts:100-118`). Dampaknya hanya kosmetik, dan cache hanya dipakai di browser.
8. **Sumber hubungan peta ringkas lebih ketat** (code-reviewer; `src/lib/recordings/recording-map.ts:224-242`).
   - Kata utama nama konsep yang terpisah di dua segmen berurutan tidak lagi dihitung.
   - Ini perubahan perilaku yang dapat diterima; komentarnya perlu disesuaikan.
   - Termasuk juga catatan kecil react-reviewer: `relationsOf` menyalin array per penambahan.

### Diverifikasi aman

- **Keamanan:**
  - `keepOldContent` tidak membawa data lintas rekaman;
  - rute tetap hanya untuk pemilik, lewat RLS;
  - penyamaran link berbagi tidak berubah.
- **Database:**
  - tidak ada migrasi atau kueri baru;
  - klaim dilepas di semua jalur yang tidak menyimpan;
  - simpan tetap atomik.
- **Kode:** pencarian sebutan dengan indeks kata setara dengan pencocokan lama (kecuali LOW 8), dan `brainMaterial`
  benar.
- **React:**
  - tidak ada hydration mismatch, karena tata letak hanya dihitung setelah komponen berjalan di browser;
  - memo efektif;
  - lompat ke awan tertutup sudah benar.
- **TypeScript:** cast di `keepOldContent` aman karena dijaga pemeriksaan jenis; non-null `!` baru aman.

## Langkah berikutnya

1. Pemilik memutuskan perbaikan 2 MEDIUM (disarankan sebelum merge: jeda percobaan ulang di jalur 422).
2. Merge `fase-1` ke `main` hanya dengan izin pemilik.
3. Setelah deploy, pantau galat CPU (1102) di halaman rekaman panjang.
