# Release Report — Soedirman-Talx

- **Tanggal:** 26 November 2026
- **Commit yang direview:** `5d9a6ce` (branch `fase-1`)
- **Cakupan:** semua perubahan sejak `main` (`84fa838..5d9a6ce`):
  - bagian 28 dan 31: modal Bagikan, halaman Kelola Link, token link berbagi terenkripsi (migrasi `0026`);
  - perbaikan rekaman lama di rencana bagian 29;
  - bagian 32: tombol kembali, susunan tombol halaman rekaman, Zona berbahaya, cari judul (migrasi `0027`), nomor
    halaman, lazy-load, dan loading saat ganti bahasa.

## Vonis: GO dengan catatan

- Tahap 1 lulus.
- Tidak ada temuan CRITICAL atau HIGH.
- Ada 2 temuan MEDIUM. Atas izin pemilik, keduanya langsung diperbaiki di commit berikutnya dan tesnya lulus (lihat
  "Perbaikan").
- Ada 7 temuan LOW. Tidak ada yang menghalangi rilis.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 154 tes, 108 dilewati (tes DB) |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 13 berkas, 108 tes |
| `npx playwright test` | Lulus: 13 tes |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical (sama dengan sebelumnya) |
| File rahasia ter-track git | Tidak ada; yang ter-track hanya `.env.example` |

## Tahap 2 — Temuan

### CRITICAL / HIGH

Tidak ada.

### MEDIUM (sudah diperbaiki)

1. **Urutan daftar berhalaman tanpa tie-breaker** (database-reviewer)
   - Lokasi: `src/lib/recordings/queries.ts:57`, `src/lib/brains/queries.ts:68`, `:84`, `:241`.
   - Dampak: rekaman yang dibuat pada waktu yang sama, misalnya hasil impor massal, bisa muncul dua kali atau terlewat di
     batas halaman 1 dan 2.
   - Perbaikan:
     - ditambahkan `id desc` sebagai urutan kedua di keempat kueri;
     - tes baru memeriksa bahwa 26 rekaman yang dibuat dalam satu transaksi terbagi ke halaman 1 dan 2 tanpa
       tumpang tindih, dan urutannya sama di setiap pemanggilan.
2. **`getBrain` masih memuat semua rekaman brain** (performance-optimizer)
   - Lokasi: `src/lib/brains/queries.ts:146`, dipakai `src/app/(app)/brain/[id]/page.tsx`.
   - Dampak: daftar rekaman brain sudah berhalaman, tetapi setiap kali halaman brain dibuka, semua rekaman brain tetap
     dibaca. Brain bersama dengan ratusan rekaman jadi lambat.
   - Perbaikan:
     - `getBrain` tidak lagi memuat rekaman;
     - fungsi baru `getBrainSummarySources` mengambil jumlah rekaman yang selesai dan judul rekaman yang dirujuk
       summary brain dalam satu kueri;
     - tes database baru mencakup pemilik dan orang luar;
     - hasilnya dibandingkan dengan cara lama pada data nyata: cocok untuk satu-satunya brain yang sudah punya
       summary (hanya jumlah yang dicetak).

### LOW (belum diperbaiki, menunggu keputusan pemilik)

1. **Kotak cari tidak ikut berubah saat alamat berubah dari luar**
   - Ditemukan oleh typescript-reviewer dan react-reviewer.
   - Lokasi: `src/components/nav/search-box.tsx:25-29`.
   - Dampak: setelah tombol Kembali di browser, daftar sudah memakai kata baru, tetapi kotak masih menampilkan kata
     lama.
2. **Halaman di luar jangkauan tanpa tombol halaman** (code-reviewer)
   - Lokasi: `src/app/(app)/beranda/page.tsx` dan halaman brain.
   - Dampak: `?halaman=999` menampilkan "Halaman ini kosong" tanpa tautan kembali ke halaman terakhir.
3. **`aria-current="page"` pada teks "Halaman n dari N"** (react-reviewer)
   - Lokasi: `src/components/nav/pager.tsx:44`.
   - Dampak: pembaca layar menyebut teks itu sebagai halaman aktif, padahal bukan tautan.
4. **Modal Bagikan bisa tertutup saat teks diseret keluar kotak** (react-reviewer)
   - Lokasi: `src/components/recordings/share-dialog.tsx:~153`.
   - Dampak: link yang baru dibuat hilang dari layar, meski masih bisa disalin dari Kelola Link.
5. **Cast `as ShareDuration` pada nilai pilihan masa berlaku** (typescript-reviewer)
   - Lokasi: `src/components/recordings/share-dialog.tsx:204`.
   - Dampak: hanya terjadi bila daftar pilihan salah ketik; API lalu menolak dengan galat 400.
6. **Cari dengan 1–2 huruf tidak memakai indeks trigram** (performance-optimizer)
   - Dampak: kueri memindai semua rekaman milik pengguna. Masih ringan untuk jumlah data per pengguna saat ini.
7. **`listBrains` tanpa batas di halaman rekaman dan Kelola Link** (performance-optimizer)
   - Ini kode lama, bukan regresi.
   - Dampak: baru terasa bila satu pengguna punya sangat banyak brain.

Satu catatan dari database-reviewer tidak dihitung sebagai temuan: `listBrainRecordings` belum punya indeks
pendukung untuk urutan `recorded_at`. Indeks baru perlu bila satu brain berisi ribuan rekaman.

### Diverifikasi aman

- **Keamanan:** tidak ada temuan.
  - Token hanya bisa diambil oleh yang boleh membagikan rekaman: lewat RLS `share_links_read`, dan hanya untuk link
    yang aktif.
  - Enkripsi memakai AES-GCM dengan IV acak, dan id link sebagai additionalData.
  - Kunci hanya ada di server. Respons token memakai `no-store`, dan token maupun kunci tidak tercetak di log.
  - Hapus rekaman dan brain tetap diperiksa di server lewat RLS.
  - Pola pencarian di-escape dan dikirim sebagai parameter.
- **Database:**
  - migrasi `0026` dan `0027` hanya menambah;
  - `schema.ts` dan snapshot cocok;
  - semua kueri baru lewat `readAsUser` atau `withUser`;
  - tes orang luar mencakup daftar, brain, header, chunk, token, dan konteks.
- **React:**
  - token dan kunci tidak terkirim ke klien;
  - `<dialog>` modal bisa ditutup dengan Escape dan mengembalikan fokus;
  - timer debounce dibersihkan;
  - tombol Hapus di Zona berbahaya juga dijaga di submit.
- **Performa:**
  - jumlah kueri Neon per halaman antara sekitar 5 dan 11, jauh di bawah batas 50;
  - debounce 350 ms;
  - tidak ada pustaka berat baru.
- **Tidak berubah di rentang ini:** perekam, `src/lib/pipeline/`, `src/lib/audio/`, dan `src/components/graph/`.

## Langkah berikutnya

1. Pemilik mengisi rahasia `SHARE_TOKEN_KEY` di Cloudflare dengan nilai yang sama dengan `.env.local`. Tanpa rahasia
   ini, membuat link baru di produksi gagal dengan galat 503.
2. Merge `fase-1` ke `main` dengan fast-forward, hanya setelah pemilik mengizinkan.
3. Setelah deploy, buat dan jalankan migrasi pencabutan link lama yang belum punya `token_ciphertext` (PLAN bagian 31).
4. Pemilik mencoba salin otomatis dan lembar bagikan di HP.
5. Temuan LOW diputuskan pemilik: diperbaiki sekarang atau nanti.
