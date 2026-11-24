# Release Report — Soedirman-Talx

- **Tanggal:** 24 November 2026
- **Commit:** `2dc01e4` (branch `fase-1`)
- **Cakupan:** semua perubahan sejak `main` (`4f1705c..2dc01e4`):
  - perbaikan 6 temuan MEDIUM dari release-gate sebelumnya;
  - aturan kerja graphify di `CLAUDE.md`.

## Vonis: GO dengan catatan

Tahap 1 lulus. Tidak ada temuan CRITICAL, HIGH, atau MEDIUM. Keenam temuan MEDIUM dari laporan sebelumnya
terverifikasi sudah tertutup. Ada 7 temuan LOW baru, dan tidak ada yang menghalangi rilis.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 144 tes, 100 dilewati (tes DB) |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 12 berkas, 100 tes. Dijalankan pada kode yang sama; sesudahnya hanya dokumen yang berubah. |
| `npx playwright test` | Lulus: 12 tes |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical (sama dengan sebelumnya) |
| File rahasia ter-track git | Tidak ada; yang ter-track hanya `.env.example` |

Catatan: percobaan pertama Playwright gagal karena server pengembangan belum siap dalam 120 detik (kompilasi awal).
Setelah server dinyalakan dan dipanaskan lebih dulu, semua tes lulus.

## Tahap 2 — Temuan

### Perbaikan MEDIUM sebelumnya (terverifikasi tertutup)

1. **M1, batas 30 hari link berbagi.** Aturan baris `share_links_create` mengikat `created_at` ke `now()` ±1 menit dan
   `expires_at` ke `now()` + 30 hari 1 menit (migrasi `0025`, sudah berlaku di database). Kolom lain yang bisa diisi
   saat INSERT tidak berdampak keamanan. Tes menutup celah lama (security, database).
2. **M2, ambang "macet".** Sekarang 45 menit, konsisten di `retry/route.ts`, status rekaman, dan teks UI (code, react).
3. **M3, id instance lanjutan.** Format `<id instance pertama>-h<hop>`. Langkah yang diulang memakai instance yang sudah
   ada, dan tidak bentrok dengan rantai dari "Proses ulang" (code, typescript).
4. **M4, permintaan keluar per potongan.** Satu transaksi per potongan; hop 6 potongan sekitar 24 permintaan
   (performance, database).
5. **M5, versi Collective Brain.** Paling banyak 5 per instance; tidak ada loop tanpa ujung, dan `saran-koneksi`
   tetap jalan sekali di hop terakhir (code, performance).
6. **M6, panel Bagikan.** Respons divalidasi skema Zod bersama di `src/lib/share/api.ts`. File ini aman diimpor klien
   (typescript, react).

### LOW (baru)

- **Link berbagi:**
  - Bila jam Worker lebih cepat dari jam Neon lebih dari 1 menit, link 30 hari ditolak dengan pesan "Kamu tidak boleh
    membagikan versi ini." Risiko yang sama sudah ada di aturan lama (`src/lib/share/store.ts`, migrasi `0025`).
    Saran: hitung `expires_at` di SQL, atau bedakan galat RLS dari galat lain (security).
  - Bila respons pembuatan link tidak valid, link mungkin sudah terbentuk walau UI menampilkan galat. Daftar link
    dimuat ulang, jadi link itu terlihat dan bisa dicabut (`share-panel.tsx:95-99`, react).
  - Skema respons longgar: tanggal hanya `z.string()`, dan `viewCount` bukan bilangan bulat non-negatif
    (`src/lib/share/api.ts:12-13`, typescript).
  - Bentuk respons server hanya dijaga tipe TypeScript, belum ada tes yang mem-parse keluaran `listShareLinks` dengan
    skema bersama (typescript).
- **Alur pemrosesan:**
  - Hop terakhir menumpuk `versi-brain` dan `saran-koneksi`. Bila `saran-koneksi` gagal sampai 3 kali, permintaan
    keluar bisa mendekati 50, dan saran koneksi hilang diam-diam. Rekaman tetap selesai (`workflow.ts:402-423`,
    performance).
  - Hop tambahan untuk lebih dari 5 brain mengulang langkah dasar (memuat seluruh transkrip dua kali). Ini tidak
    melewati batas, tetapi boros (`workflow.ts`, performance).
  - Catatan pemakaian satu potongan bisa tercatat dua kali bila hasil langkah hilang setelah commit. Ini bukan
    regresi; celahnya lebih kecil dari sebelumnya (`store.ts:132-139`, code).

### LOW (dari laporan sebelumnya, masih terbuka)

- **Link berbagi:**
  - Halaman publik menulis `view_count` di setiap kunjungan tanpa pembatas laju.
  - `purge_share_links` dan `open_share_link` bisa dipanggil semua `app_user`. Tidak berbahaya.
  - Tidak ada indeks `share_links (brain_id, recording_id)` dan `created_by`.
  - Dua pembicara bernama sama mendapat satu label saat disamarkan. Nama tidak bocor.
- **Panel Bagikan:**
  - Efek pemuatan daftar link tanpa penanda batal.
  - Pesan galat dari server yang tidak ada di kamus tampil dalam bahasa Indonesia.
- **Alur pemrosesan dan AI:**
  - Galat kuota AI masih dicoba ulang dua kali oleh Workflows sebelum gagal.
  - Beberapa `console.error` lama mencatat objek galat utuh: `workflow.ts`, `brain.ts:175`, `format/route.ts:75`.
  - Cast ganda `AI as unknown as AiRunner` di tiga tempat.
  - Langkah pembicara membaca seluruh transkrip berulang kali.
  - `findBrainCandidates` tidak memakai indeks HNSW untuk brain yang sangat besar.
  - `status-panel.tsx:44` memakai cast tanpa Zod untuk respons polling status.
- **Lain-lain:**
  - `scheduled` tanpa tipe kembalian eksplisit.
  - `extractJson` meneruskan `SyntaxError` tanpa konteks.

### Terverifikasi aman (ringkas)

- Aturan hak akses bagian 6 tetap terjaga. Migrasi `0025` hanya mempersempit izin INSERT dan tidak mengubah GRANT.
- Snapshot dan journal Drizzle `0025` konsisten dengan migrasinya.
- `saveChunkSegments` memenuhi RLS `usage_log` dan `recordings`, dan rollback bersama bila gagal.
- Rekaman 3 jam aman: setiap hop dibatasi konstanta, dan `MAX_HOPS` 100 cukup.
- Tidak ada rahasia di client component, dan token link tidak masuk log.
- Folder `src/lib/audio/` dan `src/components/graph/` belum ada.

## Langkah berikutnya

1. Push `fase-1`, lalu merge ke `main` (deploy) setelah pemilik mengizinkan.
2. Setelah deploy:
   - pastikan Cron Trigger `17 3 * * *` terdaftar di dasbor Cloudflare;
   - uji link berbagi dari HP (buat, buka, cabut);
   - pantau rekaman panjang berikutnya: rantai instance (`…-h1`, `…-h2`) dan tidak ada pemrosesan ganda.
3. Temuan LOW dikerjakan bila pemilik setuju. Yang paling layak: pisahkan `saran-koneksi` ke instance sendiri, dan
   hitung `expires_at` link di database.
