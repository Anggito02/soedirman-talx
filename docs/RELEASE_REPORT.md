# Release Report — Soedirman-Talx

- **Tanggal:** 30 November 2026 (release-gate perbaikan MEDIUM 29/30/F5.4)
- **Commit yang direview:** `49852ef`, branch `fase-1` (diff `e3bde3b..49852ef`)
- **Cakupan:** perbaikan temuan MEDIUM release-gate bagian 34/29/30/F5.4 (laporan lama: `git show c296be9:docs/RELEASE_REPORT.md`):
  - jeda 10 menit "Susun ulang summary" (`summary-request.ts`, rute `api/recordings/[id]/summary`);
  - validasi Zod respons sakelar "Buat summary otomatis" dan pesan galat tombol summary;
  - service worker: pengambilan latar belakang dilewati dalam mode hemat data dan ditunda 3 detik.
- **Release-gate sebelumnya:** bagian 35 ulang (`2736619`): GO dengan catatan, 10 LOW. Isinya ada di git
  (`git show b4a25dc:docs/RELEASE_REPORT.md`).
- **Produksi saat ini:** `main` = `7f9d15e` (28 November 2026). Perbaikan ini belum di-merge.

## Vonis: GO

Tahap 1 lulus, dan kedua reviewer tidak menemukan masalah. Release-gate ini ringkas: hanya reviewer yang relevan
dengan diff kecil ini (keamanan dan kode) yang dijalankan.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 303 tes |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 16 berkas, 136 tes. Percobaan pertama gagal di `bootstrap.test.ts` (tidak disentuh diff ini), lalu lulus saat diulang: gangguan koneksi sesaat |
| `npx playwright test` | Lulus: 14 tes |
| File rahasia ter-track git | Tidak ada |

## Tahap 2 — Review

| Reviewer | Vonis | Catatan |
|---|---|---|
| security-reviewer | AMAN | Jeda tidak bisa dilewati: hanya rute summary yang memulai rantai susun ulang, dan pemeriksaannya dalam satu transaksi `for update`. Pesan `hemat` hanya bisa mengurangi pengambilan. |
| code-reviewer | AMAN | `summaries.created_at` hanya ditulis `saveSummary`; jalur lain hanya mengubah `layers`. `setTimeout` di service worker ikut ditunggu `waitUntil`. |

## Status 4 MEDIUM lama

1. Susun ulang summary tanpa batas: **tertutup** (jeda 10 menit, ada tes DB).
2. Rekaman `transcribed` sebelum deploy: **tertutup dengan sendirinya**; kode sudah di produksi sejak 28 November.
3. Respons JSON tanpa validasi: **tertutup**.
4. Pengambilan HTML latar belakang: **tertutup** (hemat data dan tunda 3 detik).

## Langkah berikutnya

1. Merge `fase-1` ke `main` hanya dengan izin pemilik. Isinya perbaikan ini dan migrasi `0034` di skema Drizzle (migrasi
   itu sudah berjalan di database).
2. LOW yang masih menunggu keputusan pemilik: 10 dari bagian 35 (`git show b4a25dc:docs/RELEASE_REPORT.md`), 11 dari
   bagian 34/29/30/F5.4 (`c296be9`), dan 15 lama (`2727349`).
