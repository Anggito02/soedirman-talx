# Release Report — Soedirman-Talx

- **Tanggal:** 27 November 2026 (release-gate ulang bagian 35)
- **Commit yang direview:** `e711263` (perbaikan) dan `2736619` (perbaikan susulan dari temuan release-gate ulang), branch
  `fase-1`
- **Cakupan:** perbaikan temuan release-gate bagian 35 (`4f240cc..2736619`):
  - sesi penyunting peta (`map-edit-session.tsx`);
  - editor mind map dan peta konsep;
  - tanda versi AI;
  - migrasi `0033`;
  - pemuatan suntingan di halaman rekaman.
- **Release-gate sebelumnya:**
  - bagian 35 (commit `4f240cc`): NO-GO, 1 HIGH dan 8 MEDIUM; isi laporannya ada di git (`git show 4f240cc:docs/RELEASE_REPORT.md`);
  - bagian 34 persiapan, 29, 30, dan Fase 5 bagian 4 (commit `c296be9`): GO dengan catatan, 4 MEDIUM dan 11 LOW.
    Perbaikannya masih menunggu keputusan pemilik.

## Vonis: GO dengan catatan

- Tahap 1 lulus.
- HIGH dan kedelapan MEDIUM release-gate bagian 35 tertutup, atas izin pemilik.
- Release-gate ulang menemukan 2 MEDIUM lagi, dan keduanya sudah ditutup di commit `2736619`:
  - satu regresi dari perbaikan itu sendiri (balapan simpan);
  - satu MEDIUM lama yang ternyata belum efektif (baris `memo` tetap dirender ulang).
- Tidak ada CRITICAL, HIGH, atau MEDIUM yang tersisa. Sisanya LOW.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 302 tes, 136 dilewati (tes DB), di `2736619` |
| `npm run build` | Lulus, di `2736619` |
| `npm run test:db` (Neon) | Lulus: 16 berkas, 135 tes, di `e711263` (perbaikan susulan tidak menyentuh database) |
| `npx playwright test` | Lulus: 14 tes, di `e711263` |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical (sama dengan sebelumnya) |
| File rahasia ter-track git | Tidak ada; yang ter-track hanya `.env.example` |

## Status temuan release-gate bagian 35

| Temuan | Status |
|---|---|
| HIGH: "Selesai menyunting" menutup walau perubahan belum tersimpan | **Tertutup.** Menunggu simpan yang berjalan, mencoba lagi, dan bila tetap gagal menampilkan "Tutup tanpa menyimpan" tanpa menutup. Diuji di browser dengan nama kosong dan simpan yang sedang berjalan. |
| MEDIUM 1: simpan otomatis mengulang tanpa batas | **Tertutup.** Dokumen yang gagal tidak dicoba ulang sampai ada perubahan. Batas 500 simpul/6 tingkat dan 400 konsep/1.500 hubungan/60 awan dicek sebelum mengirim. Diuji di browser: saat jaringan putus hanya ada 1 percobaan, dan setelah pulih tersimpan. |
| MEDIUM 2: suntingan versi tim terbaca setelah rekaman dikeluarkan | **Tertutup** (migrasi `0033`, sudah dijalankan). Kebijakan baca bagian Collective mensyaratkan rekaman ada di brain itu, dan `remove_recording_from_brain` menghapus suntingan versi tim. Ada tes regresi. |
| MEDIUM 3: interval kunci tanpa `try/catch`, dan lepas karena diam walau simpan gagal | **Tertutup.** |
| MEDIUM 4: Ctrl+Z diambil alih di kolom teks, dan urungkan per huruf | **Tertutup.** Riwayat memakai reducer dan ketikan beruntun per kolom digabung. Diuji di browser: tiga ketikan menjadi satu urungkan. |
| MEDIUM 5: respons JSON dicast tanpa validasi | **Tertutup.** Respons divalidasi Zod, dan dokumen diperiksa skema jenis petanya. |
| MEDIUM 6: kanvas tidak bisa digeser dengan papan ketik | **Tertutup.** Tab lalu tombol panah (Shift untuk lebih jauh). Diuji di browser. |
| MEDIUM 7: render ulang seluruh daftar per ketikan | **Tertutup di `2736619`.** Baris `memo` dengan callback stabil, dan `updateNode` membagi simpul yang tidak berubah. Ada tes unit. |
| MEDIUM 8: halaman memuat suntingan yang tidak ditampilkan | **Tertutup.** Suntingan versi dasar tidak dimuat saat membuka versi tim, dan dokumen hanya dibaca bila pernah disimpan. |
| MEDIUM baru (release-gate ulang): dua simpan paralel setelah menunggu simpan yang sama | **Tertutup di `2736619`.** Simpan diserialkan. Diuji di browser: Selesai saat simpan berjalan hanya menghasilkan 1 simpan, dan kunci lepas. |

## LOW yang tersisa (menunggu keputusan pemilik)

1. **"Kembalikan ke versi AI" lalu simpan membuat peta brain tidak memakai konsep ekstraksi rekaman itu**
   (`src/lib/pipeline/brain.ts`).
2. **Galat CHECK ukuran dokumen (23514) menjadi 500, bukan "isi tidak sah"** (`edit-store.ts`). Batas aplikasi 200 KB
   sudah mencegah kebanyakan kasus.
3. **FK `edited_by`, `locked_by`, `saved_by` tidak berindeks.**
4. **Celah tes:** batas ukuran, `set null`, dan pengambilalihan oleh editor non-pemilik.
5. **Cast `as MindMapDoc` / `as ConceptDoc` di halaman dan link berbagi, serta `getContext("2d")!` di unduh PNG.**
6. **`window.confirm` untuk hapus simpul dan "Kembalikan ke versi AI".**
7. **Konversi dan hash dokumen AI di server per render:** pantau CPU untuk rekaman besar.
8. **Render ulang SVG kanvas peta konsep saat menggeser:** bisa terasa berat di HP untuk peta besar.
9. **Tidak ada peringatan "koneksi bermasalah"** bila perpanjangan kunci gagal berulang. Galat baru tampil saat simpan
   berikutnya.
10. **Nama yang diketik sendiri tidak disamarkan di link anonim, dan link selalu menampilkan suntingan terbaru.**
    Keduanya sesuai rancangan dan sudah dijelaskan di modal Bagikan.

## Langkah berikutnya

1. Pemilik memilih palet mode gelap (bagian 34). Pemasangannya kecil dan bisa ikut merge yang sama.
2. Pemilik memutuskan 4 MEDIUM release-gate bagian 34/29/30/F5.4 (`git show c296be9:docs/RELEASE_REPORT.md`). Yang
   disarankan sebelum merge: jeda "Susun ulang summary" dan validasi sakelar pengaturan.
3. Merge `fase-1` ke `main` hanya dengan izin pemilik.
4. Setelah deploy, jalankan migrasi yang menghapus bawaan `now()` di `recordings.summary_requested_at` (bagian 29).
5. Sampai deploy, jangan membuat rekaman lewat server lokal.
