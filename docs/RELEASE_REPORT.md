# Laporan Release Gate

- **Tanggal:** 22 November 2026 (sebelum merge Fase 3 bagian 1 dan 2 ke `main`)
- **Commit:** `b031f69` (cabang `fase-1`); `main` di `82f1250` (gate penutup Fase 2, GO dengan catatan).
- **Cakupan:** perubahan `82f1250..b031f69`: Collective Brain, anggota, peran, tautan undangan (migrasi 0018, 0019),
  saran koneksi (migrasi 0020), dan perbaikan halaman 500 saat Neon Auth memperbarui sesi.

## Vonis: GO dengan catatan

Tahap 1 lulus seluruhnya. Tahap 2 (enam pemeriksa) tidak menemukan CRITICAL. Dua temuan HIGH dari pemeriksa performa
diukur langsung di Neon dan diturunkan ke MEDIUM (lihat di bawah). Sisanya MEDIUM dan LOW. Aturan 1 sampai 7 dinyatakan
terpenuhi oleh pemeriksa keamanan dan kode; aturan 8 tetap dijaga rute audio yang membaca lewat RLS.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus, 100 tes |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus, 85 tes (termasuk `collective.test.ts` dan `connections.test.ts`) |
| `npx playwright test` | Lulus, 8 tes, pada dev server yang sudah dihangatkan |
| `npm audit --omit=dev` | 13 moderate, tanpa high/critical (tetap sama) |
| `git ls-files` file rahasia | Hanya `.env.example` |

## Tahap 2 — Temuan

Pemeriksa: security-reviewer, database-reviewer, code-reviewer, typescript-reviewer, react-reviewer,
performance-optimizer. Semuanya tanpa CRITICAL.

### HIGH yang diturunkan setelah diukur

Pemeriksa performa menandai fungsi `SECURITY DEFINER` di kebijakan RLS (`recording_shared_with_me` di
`transcript_segments`, `can_read_brain` di `concepts`/`relations`) sebagai HIGH karena dipanggil per baris. Diukur dengan
`EXPLAIN ANALYZE` sebagai `app_user` pada rekaman terpanjang (196 segmen): pemilik 0,75 ms (pemeriksaan pemilik
dihitung sekali sebagai hashed subplan); anggota Collective Brain 4,8 ms, sekitar 24 µs per baris, kira-kira 70 ms untuk
rekaman 3 jam. Masih wajar, jadi MEDIUM: ubah ke bentuk "hitung sekali per kueri" (`recording_id in (select
shared_recording_ids())`, `brain_id in (select readable_brain_ids())`) sebelum data membesar.

### MEDIUM

1. **`remove_recording_from_brain` tidak memeriksa rekaman memang ada di brain itu** —
   `db/migrations/0018_collective_brains.sql`. Pemilik rekaman bisa memanggilnya dengan brain lain yang ia ketahui UUID-nya
   dan memangkas konsep yatim di brain itu. Saran: syaratkan `recording_in_brain(r, b)` dan pangkas hanya konsep yang
   tautannya baru dihapus.
2. **Tulis `recording_embeddings` terlalu longgar** — `0020`. Anggota mana pun, termasuk viewer, bisa menimpa embedding
   rekaman orang lain dan merusak skor saran koneksi pemiliknya. Saran: INSERT untuk editor/owner bersama, UPDATE hanya
   pemilik rekaman, dengan tes viewer ditolak.
3. **Terima saran tidak atomik** — `src/app/api/suggestions/[id]/route.ts`. Status `accepted` dan keanggotaan di dua
   transaksi; galat selain RLS dijawab 403. Saran: satu `withUser` untuk keduanya, bedakan galat RLS.
4. **Pembaruan sesi tanpa pengaman putaran** — `src/lib/auth/server.ts`, `src/app/api/sesi/segarkan/route.ts`. Bila
   cookie gagal diperbarui, halaman bisa mengalihkan berulang. Deteksi galat juga bergantung teks pesan. Saran: penanda
   sekali pakai di `next`, dan tes unit deteksi galat.
5. **Balasan AI saran koneksi dibuang seluruhnya bila satu butir menyimpang** — `connectionCheckSchema` (`terkait` null
   atau 1/0, teks lebih panjang dari batas). Saran: baca null sebagai tidak terkait, potong teks, parse per butir.
6. **Panjang hasil embedding tidak diperiksa** — `src/lib/connections/suggest.ts`. Saran: lempar galat jelas bila jumlah
   vektor tidak sama dengan batch.
7. **`RecordingBrains` dipasang ulang lewat `key` saat halaman diperbarui** — `src/app/(app)/rekaman/[id]/page.tsx`.
   Permintaan yang masih berjalan untuk brain lain kehilangan status sibuknya.
8. **Kinerja RLS per baris** (lihat bagian di atas).

### LOW

- Tes `forget_recording` untuk pemilik rekaman yang hanya viewer di Collective Brain belum ada.
- Kebijakan DELETE `brain_recordings` membolehkan hapus langsung tanpa pembersihan aturan 5 (aplikasi memakai fungsi).
- Anggota bisa menulis objek R2 yatim lewat PUT potongan pada rekaman bersama yang masih `uploading`.
- `logUsage` saran koneksi bisa tercatat ganda saat langkah diulang, atau membuang hasil AI bila gagal; rute saran
  menelan galat tanpa log; cast `env.AI as unknown as AiRunner`.
- Backfill embedding (sampai 40 rekaman) dalam satu langkah Workflow; `findBrainCandidates` memakai `array_agg` per brain.
- Panel anggota: "Tersalin" tidak diumumkan, tautan yang dicabut tetap tampil, tombol "Cabut" tanpa nama pembeda,
  pemilik tambahan bisa menurunkan perannya sendiri tanpa konfirmasi.
- Tombol "Gabung" tidak bekerja bila diklik sebelum hidrasi (terlihat saat uji dua akun).
- Petunjuk "beri nama yang sama" tampil untuk pembaca di panel pembicara; saran lain ke brain yang sama tetap tampil
  setelah satu diterima.
- Nama brain dan konsep dari anggota lain masuk prompt saran koneksi (sudah dikutip JSON dan dibatasi Zod).

## Langkah berikutnya

1. Merge `fase-1` ke `main` (membawa perbaikan sesi login ke produksi).
2. Perbaiki MEDIUM 1, 2, dan 4 lebih dulu (hak akses dan login), lalu sisanya.
3. Lanjut Fase 3 potongan ketiga: pencarian di dalam brain. Kalibrasi ambang saran koneksi saat ada rekaman bertopik sama.
