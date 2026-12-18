# Release Report — Soedirman-Talx

- **Tanggal:** 11 Desember 2026
- **Cakupan:** bagian 38 (commit `7a3f1f3` di `fase-1`): segel versi AI (MEDIUM `asli`), temuan LOW lama, dan
  pembaruan alat pengembangan. Dibandingkan dengan `a3f6a1d` (produksi: `main` = `3e86945`).
- **Vonis:** **GO dengan catatan** (0 CRITICAL, 0 HIGH, 1 MEDIUM, 10 LOW)

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 320 tes (141 tes DB dilewati di sini) |
| `npm run build` | Lulus ("Build complete") |
| `npm run test:db` | Lulus: 141 tes (dijalankan sebelum commit; tes DB tidak berubah sesudahnya) |
| `npx playwright test` | Lulus: 14 tes |
| `npm audit --omit=dev` | 0 critical, 0 high, 14 moderate (sebelumnya 1 critical, 5 high) |
| `git ls-files` rahasia | Bersih (hanya `.env.example`) |

Migrasi `0036_resummary_pending` (hanya menambah kolom) **sudah berlaku di database produksi bersama**. Kode produksi
lama tetap berjalan karena kolomnya punya nilai bawaan.

## Tahap 2 — Review

| Agent | Vonis |
|---|---|
| code-reviewer | AMAN (1 LOW) |
| security-reviewer | AMAN (1 LOW) |
| performance-optimizer | AMAN (4 catatan LOW) |
| typescript-reviewer | ADA TEMUAN (1 MEDIUM, 3 LOW) |
| react-reviewer | ADA TEMUAN (2 LOW, salah satunya sama dengan MEDIUM di atas) |
| database-reviewer | AMAN (3 LOW) |

Yang diverifikasi aman, antara lain:
- Segel versi AI: kunci HKDF terpisah dari kunci token link, segel terikat ke rekaman, brain, dan jenis peta,
  verifikasi berwaktu konstan, dan sidik dokumen dihitung ulang di server.
- Tanpa kunci, peta selalu dianggap suntingan (gagal aman).
- Segel tidak sampai ke pembaca, link berbagi, atau orang luar.
- Snapshot Riwayat berjalan di satu transaksi dengan `FOR UPDATE`.
- Alur `resummary_pending` aman diulang.
- Tidak ada cast atau `any` baru.

### MEDIUM

1. **`useConfirm`: promise bisa menggantung** — `src/components/ui/confirm-dialog.tsx:29-52`
   - Dampak: `confirm()` yang dipanggil lagi saat dialog terbuka menimpa `resolve` lama. Hal yang sama terjadi bila
     komponen dilepas saat dialog terbuka, atau dialog ditutup browser tanpa lewat tombol. Pemanggil yang menunggu
     tidak pernah lanjut, sehingga satu handler klik hilang. Tidak ada kebocoran data atau aksi ganda.
     react-reviewer menilainya LOW.
   - Saran: simpan `resolve` di ref; selesaikan yang lama dengan `false` sebelum yang baru; tambahkan
     `onClose={() => answer(false)}` dan pembersihan saat dilepas.

### LOW

1. **Segel tidak terikat versi summary** — `src/lib/maps/ai-seal.ts:62-75`
   - Dampak: penyunting sah bisa mengirim ulang versi AI lama beserta segelnya. Petanya lalu tercatat sebagai "versi
     AI", padahal summary-nya sudah lebih baru. Hanya pada peta yang memang boleh ia sunting.
   - Saran: masukkan id atau versi summary ke pesan HMAC, atau terima risikonya.
2. **`aiRunner` melempar secara sinkron** — `src/lib/ai/workers-ai.ts:34-39`, `text.ts:17`
   - Dampak: galat sinkron binding tidak menjadi rejection. `textGenerator` melempar saat dibuat bila binding `AI`
     tidak ada.
   - Saran: bungkus dengan `async`.
3. **`numberList` menerima `"0x10"` atau `"1e2"`** — `src/lib/pipeline/schemas.ts:30-37`
   - Dampak: rujukan sumber bisa salah tanpa terdeteksi, meski kasusnya langka.
   - Saran: untuk string, terima hanya `/^\d+$/`.
4. **Ternary identik di `toEdit`** — `src/lib/maps/edit-store.ts:61`
   - Dampak: hanya untuk mempersempit tipe, jadi membingungkan pembaca.
   - Saran: beri komentar, atau sederhanakan.
5. **Kotak cari tidak ikut berubah saat Kembali ke kata yang sama dengan pencarian terakhir** —
   `src/components/nav/search-box.tsx:26-32`
   - Saran: kosongkan `pushed` setelah perubahan URL diterapkan.
6. **Urutan hubungan tersimpan tanpa indeks pendukung** — `src/lib/concepts/store.ts`
   - Dampak: Postgres mengurutkan semua hubungan satu brain sebelum `limit 2000`.
   - Saran: indeks `(brain_id, support desc)` bila brain sangat besar.
7. **`listBrains` dipotong di 300 tanpa pemberitahuan** — `src/lib/brains/queries.ts`
   - Saran: tampilkan catatan bahwa daftar dipotong, atau sediakan pencarian di pilihan brain.
8. **Celah tes DB** — `tests/db/map-edits.test.ts`, `main-brain-optional.test.ts`, `collective.test.ts`
   - Belum ada tes untuk: segel `asli` tanpa suntingan, `baseVersion` basi, dan penerusan `resummaryPending` di
     retry.
   - Pembersihan data di `collective.test.ts` tidak memakai `finally`.
9. **Seret konsep tetap menggambar ulang seluruh kanvas sekali per bingkai** — `concept-map-editor.tsx:384-398`
   - Saran: biarkan, kecuali terasa berat di HP.
10. **Catatan kecil kinerja:** urutan kunci cache awan, dan biaya segel per render (di bawah 1 ms). Biarkan.

## Tindak lanjut (18 Desember 2026)

Atas izin pemilik, MEDIUM (commit `b33a4ba`) dan semua LOW diperbaiki; rinciannya di `docs/PLAN.md` bagian 38
("Perbaikan temuan release-gate bagian 38"). Catatan kinerja butir 10 dibiarkan.

| Pemeriksaan ulang | Hasil |
|---|---|
| `npm run check` | Lulus: 321 tes |
| `npm run build` | Lulus |
| `npm run test:db` | Lulus: 144 tes |
| `npx playwright test` | Lulus: 14 tes |
| Review ulang code-reviewer | AMAN |

Migrasi `0037_relations_brain_support` (hanya menambah indeks) sudah berlaku di database produksi bersama.

## Langkah berikutnya

1. Pemilik memutuskan apakah MEDIUM `useConfirm`, dan LOW mana pun, diperbaiki sebelum merge.
2. Uji di browser setelah pemilik login:
   - penyunting peta: simpan, "Kembalikan ke versi AI", dan dialog konfirmasi;
   - modal Bagikan;
   - `?halaman=999`;
   - tombol Kembali di kotak cari.
3. Merge ke `main` (`git push origin HEAD:main`) hanya dengan izin eksplisit pemilik.
