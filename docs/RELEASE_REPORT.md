# Release Report — Soedirman-Talx

- **Tanggal:** 1 Desember 2026 (release-gate bagian 36, perbaikan temuan LOW)
- **Commit yang direview:** `a2456f9`, branch `fase-1` (diff `676c091..a2456f9`), ditambah tes `undoQueued` dari temuan
  review
- **Cakupan** (`docs/PLAN.md` bagian 36):
  - status rekaman dikembalikan bila rantai summary gagal dimulai (`undoQueued`, rute `api/recordings/[id]/summary`);
  - service worker: nomor generasi setelah Keluar, pembersihan respons yang ditahan, cache statis dipangkas sekali per
    20 berkas;
  - batas ukuran peta dalam byte UTF-8, dan galat CHECK `23514` menjadi 400;
  - migrasi `0035` (indeks FK `map_edits` dan `map_edit_versions`, sudah dijalankan);
  - tes database untuk celah yang tercatat.
- **Release-gate sebelumnya:** perbaikan MEDIUM 29/30/F5.4 (`49852ef`): GO, sudah di produksi (`427c25c`). Isinya
  ada di git (`git show 427c25c:docs/RELEASE_REPORT.md`).

## Vonis: GO

Tahap 1 lulus. Kedua reviewer tidak menemukan CRITICAL, HIGH, atau MEDIUM. Satu LOW sudah ditutup dengan tes, satu
dicatat sebagai risiko yang diterima di PLAN, dan satu tidak perlu diubah. Release-gate ini ringkas: hanya reviewer
yang relevan dengan diff (kode, dan database/keamanan) yang dijalankan.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 304 tes |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 137 tes. Tes "riwayat 10 versi" sempat melewati batas waktu 120 detik karena koneksi ke Neon lambat (±300 ms per kueri); lulus saat batasnya diperpanjang. Tes `undoQueued` baru juga lulus. |
| `npx playwright test` | Lulus: 14 tes |
| File rahasia ter-track git | Tidak ada |

## Tahap 2 — Review

| Reviewer | Vonis | Catatan |
|---|---|---|
| code-reviewer | AMAN, 1 LOW | Generasi service worker, pemangkasan statis, batas byte, dan `isCheckViolation` benar. |
| database-reviewer (juga keamanan) | AMAN, 3 LOW | Migrasi `0035` hanya `CREATE INDEX`. `undoQueued` lewat RLS pemilik; anggota brain lain tidak bisa mengubah status. Tidak ada data uji yang tertinggal. |

### LOW

1. **`undoQueued` belum dites:** **tertutup.** Tes DB baru membuktikan tiga hal: orang lain tidak mengubah apa pun,
   pemilik mengembalikan rekaman ke "Transkrip siap" dengan `summary_requested_at` kosong, dan rekaman yang sudah
   tidak di antrean tidak disentuh.
2. **Undo bisa balapan bila Workflow sebenarnya sudah dibuat tetapi pemanggilannya melempar galat** (kedua reviewer):
   **diterima**, dicatat di PLAN bagian 36. Pemicunya langka, dan hanya rekaman pemilik sendiri yang terkena.
3. **Undo `done` tidak mengembalikan `error` lama:** kosmetik, tidak diubah.

## Langkah berikutnya

1. Merge `fase-1` ke `main` hanya dengan izin pemilik. Migrasi `0035` sudah berjalan di database.
2. LOW yang masih menunggu keputusan pemilik tercatat di PLAN bagian 36 ("Menunggu keputusan pemilik").
