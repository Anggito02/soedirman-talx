# Release Report — Soedirman-Talx

- **Tanggal:** 1 Desember 2026 (release-gate bagian 36, termasuk keputusan pemilik "peta yang dikembalikan ke versi AI
  memakai versi AI")
- **Cakupan** (`docs/PLAN.md` bagian 36), branch `fase-1`:
  - perbaikan temuan LOW yang aman (`a2456f9`, `242ecb0`), sudah direview code-reviewer dan database-reviewer: GO;
  - dokumen yang sama dengan versi AI tidak dianggap suntingan: tanda `asli` di simpan, `edited_at` dikosongkan,
    penyunting memakai versi AI terbaru untuk baris tanpa suntingan.
- **Release-gate sebelumnya:** perbaikan MEDIUM 29/30/F5.4 (`49852ef`): GO, di produksi (`427c25c`).

## Vonis: GO dengan catatan

Tahap 1 lulus. Tidak ada CRITICAL atau HIGH. Ada 1 MEDIUM dan beberapa LOW. Sesuai aturan proyek, temuannya belum
diperbaiki dan menunggu keputusan pemilik.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 304 tes |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 16 berkas, 139 tes. Batas waktu tes suntingan peta dinaikkan ke 300 detik karena koneksi ke Neon sedang lambat (±300 ms per kueri) |
| `npx playwright test` | Lulus: 14 tes |
| File rahasia ter-track git | Tidak ada |

## Tahap 2 — Review

| Reviewer | Cakupan | Vonis |
|---|---|---|
| code-reviewer | Perbaikan LOW | AMAN, 1 LOW (diterima, dicatat di PLAN) |
| database-reviewer (juga keamanan) | Perbaikan LOW, migrasi `0035` | AMAN, 3 LOW (1 ditutup dengan tes) |
| code-reviewer | Versi AI bukan suntingan | 1 MEDIUM, 1 LOW |

### MEDIUM (menunggu keputusan pemilik)

1. **Server memercayai tanda `asli` dari klien** (`src/lib/maps/edit-store.ts`, rute `peta`).
   - Dampak: penyunting yang berhak (pemilik rekaman, atau editor Collective Brain untuk versi tim) bisa menyimpan
     dokumen apa pun dengan `asli`. Suntingan itu lalu tidak tampil di halaman, link berbagi, maupun peta brain, dan
     ditimpa versi AI saat penyunting dibuka lagi.
   - Batas risikonya: hanya orang yang memang boleh menyunting; mereka sudah bisa menimpa peta, dan "Kembalikan ke
     versi AI" yang sah memberi efek yang sama. Suntingan sebelumnya tetap ada di Riwayat. Orang tanpa hak ditolak RLS.
   - Saran: server menilai sendiri, misalnya membandingkan dokumen dengan versi AI yang disusun server dari summary
     tersimpan.

### LOW

1. **Mengembalikan ke versi AI dalam sesi yang sama tidak membuat salinan Riwayat** dari suntingan yang tersimpan
   selama sesi itu. Suntingan dari sesi sebelumnya aman, karena disalin saat penyunting dibuka.
2. Dari review perbaikan LOW: balapan langka saat Workflow gagal dimulai (diterima), dan pengembalian `error` yang
   kosmetik.

## Langkah berikutnya

1. Merge `fase-1` ke `main` atas izin pemilik (1 Desember 2026).
2. Pemilik memutuskan MEDIUM `asli` dan LOW Riwayat di atas.
