# Laporan Release Gate

- **Tanggal:** 20 November 2026 (gate penutup Fase 2, putaran kedua; putaran pertama NO-GO)
- **Commit:** `0bbd2a4` (cabang `fase-1`) ditambah perbaikan temuan putaran ini, yang di-commit bersama laporan ini.
- **Cakupan:** Fase 1 dan seluruh Fase 2. Putaran ini memeriksa perbaikan temuan putaran pertama (`1447f50`) dan
  desain ulang peta pengetahuan, daftar konsep, tindak lanjut, Inti, preferensi, serta kamus istilah (`0bbd2a4`).

## Vonis: GO dengan catatan

Tahap 1 lulus. Tahap 2 menemukan satu HIGH (aksesibilitas) dan satu MEDIUM pada komponen peta. Keduanya sudah
diperbaiki di putaran ini, lalu diperiksa ulang oleh pemeriksa React dengan hasil AMAN. Sisanya hanya LOW.
Ketiga perbaikan putaran pertama (pencarian konsep per brain, konfirmasi AI berkelompok, tulis berkelompok)
terverifikasi benar oleh pemeriksa kode dan database.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus, 93 tes (juga setelah perbaikan) |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus, 71 tes |
| `npx playwright test` | Lulus, 7 tes, pada dev server yang sudah dihangatkan. Saat server baru dinyalakan, dua tes pertama gagal karena Vite mengoptimalkan ulang dependensi dan memuat ulang halaman di kunjungan pertama (masalah lingkungan tes, bukan aplikasi). |
| `npm audit --omit=dev` | 13 moderate, tanpa high/critical (tetap sama) |
| `git ls-files` file rahasia | Hanya `.env.example` |

## Tahap 2 — Temuan

Pemeriksa: code-reviewer (AMAN), security-reviewer (AMAN), performance-optimizer (AMAN), typescript-reviewer
(AMAN), react-reviewer (HIGH dan MEDIUM, sudah diperbaiki; pemeriksaan ulang AMAN), database-reviewer.

### Sudah diperbaiki di putaran ini

- **[HIGH] Tombol nama konsep di dalam `aria-hidden`** — `src/components/recordings/concept-map.tsx`. Pembaca layar
  mendarat di tombol tanpa nama. Kini baris hubungan terbaca utuh ("A dipengaruhi B") tanpa bagian tersembunyi.
- **[MEDIUM] Susunan hasil geser dan pilihan tidak ikut diatur ulang saat peta berubah** — kunci kelompok kini dari
  isinya, dan pilihan yang konsepnya hilang diabaikan.
- [LOW] Gulir halus mengikuti pengaturan "kurangi gerakan"; alias kamus istilah tanpa duplikat; alias konsep baru
  dibatasi 20.

### LOW (belum diperbaiki)

- Pembaruan alias dihitung dari bacaan awal, sehingga dua penggabungan bersamaan di brain yang sama bisa saling
  menimpa (`src/lib/concepts/store.ts`). Pemeriksa database menilainya MEDIUM; diturunkan karena penyusunan per brain
  sudah dikunci klaim atomik, jadi penggabungan bersamaan tidak terjadi lewat aplikasi.
- Tes DB belum mencakup lebih dari 50 konsep baru (lintas kelompok tulis) dan belum punya kontrol positif untuk baca
  `concept_recordings` oleh pemilik.
- Panjang jawaban konfirmasi per kelompok tidak diperiksa; non-null `!` pada pencarian simpul peta.
- Pesan galat penyedia (Deepgram, TTS) bisa memuat potongan respons bila kelak dibungkus `NonRetryableError`.
- Perpindahan simpul lewat papan ketik tidak diumumkan ke pembaca layar.
- Peta merender ulang seluruh SVG tiap gerakan saat digeser; ringan untuk ukuran sekarang.
- Kegagalan memulai penyusunan versi brain diikuti jeda satu menit dengan pesan "baru saja disusun".
- Catatan LOW putaran pertama yang belum disentuh (konsep tidak langsung dibersihkan saat rekaman dikeluarkan dari
  Private Brain, `pruneOrphanConcepts` tanpa batas brain, ringkasan Main Brain di prompt versi brain sebelum Fase 3,
  spinner versi brain setelah 35 menit, sentinel Wake Lock).

## Langkah berikutnya

1. Merge `fase-1` ke `main` (memicu deploy produksi lewat Cloudflare) setelah disetujui.
2. Uji brain berisi lima rekaman bertopik sama, lalu tambah rekaman keenam (kriteria "Selesai jika" Fase 2), sekaligus
   kalibrasi ambang penyatuan konsep 0,92 dan 0,82.
3. Sesudah itu Fase 3 (Collective Brain). Sebelum memulai, tinjau ringkasan Main Brain di prompt versi brain dan
   `loadBrainFocus` yang menerima jenis `collective`.
