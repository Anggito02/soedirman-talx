# Laporan Release Gate — Record to Summary

- **Tanggal:** 14 November 2026
- **Commit yang diperiksa:** `c761c6b` (branch `fase-0`)
- **Lingkup:** pemeriksaan ulang menyeluruh setelah login, pembuatan akun otomatis, rombak desain, dan uji model
  summary. Gate sebelumnya ada di riwayat git file ini (commit `ee2f528`).

## Vonis: NO-GO

Tahap 1 lulus, tetapi tahap 2 menemukan 4 temuan HIGH: satu di keamanan database dan tiga di kecepatan muat
beranda. Temuan database dan kecepatan berlaku juga untuk versi live (`fe73ca3`).

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, tes unit) | Lulus, 17 tes |
| `npm run build` | Lulus |
| `npm run test:db` (hak akses dan pembuatan akun terhadap Neon) | Lulus, 22 tes |
| Tes alur utama (Playwright) | Belum ada, dijadwalkan sejak Fase 1 |
| File rahasia ter-track git | Tidak ada (hanya `.env.example` yang kosong) |
| `npm audit --omit=dev` | 25 kerentanan: 1 kritis, 4 tinggi (rincian di bawah) |

## Tahap 2 — Review paralel

Dijalankan keenam agent. performance-optimizer kali ini memeriksa kecepatan muat halaman yang sudah ada, karena
folder pipeline, audio, dan peta belum dibuat.

| Agent | Vonis | Ringkas |
|---|---|---|
| security-reviewer | Aman | 1 LOW |
| code-reviewer | Ada temuan | 1 MEDIUM, 2 LOW |
| typescript-reviewer | Ada temuan | 1 MEDIUM, 3 LOW |
| react-reviewer | Ada temuan | 3 MEDIUM, 2 LOW |
| database-reviewer | Ada temuan | 1 HIGH, 3 MEDIUM, 1 LOW |
| performance-optimizer | Ada temuan | 3 HIGH, 3 MEDIUM, 1 LOW |

### HIGH

1. **Fungsi pemeriksa keanggotaan bisa dikelabui lewat tabel sementara** — `db/migrations/0002_access_functions.sql:6,13`.
   `search_path = public` membuat `pg_temp` dicari lebih dulu, dan `workspace_members` dirujuk tanpa nama schema.
   Kode yang bisa menjalankan SQL mentah sebagai `app_user` dapat membuat tabel sementara bernama sama berisi baris
   palsu, lalu melewati aturan akses workspace dan brain. Aplikasi sekarang hanya memakai Drizzle, jadi belum ada
   jalan nyata, tetapi ini lapisan pengaman utama.
   Saran: migrasi baru dengan `search_path = pg_catalog, public, pg_temp`, rujukan `public.workspace_members`, dan
   cabut hak `TEMP` dari `PUBLIC`.
2. **Beranda menunggu dua layanan berurutan tanpa penanda apa pun** — `src/app/beranda/page.tsx:11-16`. Satu
   panggilan ke Neon Auth lalu koneksi database baru; layar kosong sampai keduanya selesai.
3. **Pembuatan akun dijalankan ulang di setiap muat beranda** — `src/lib/account/bootstrap.ts:20-48`. Pengguna lama
   tetap menjalankan dua INSERT yang tidak berguna dan tiga SELECT berurutan, sekitar 9 pernyataan SQL dalam satu
   transaksi.
4. **Koneksi database baru (WebSocket) di setiap muat** — `src/lib/db/client.ts:19-35`. Jabat tangan koneksi
   berulang sebelum query pertama; lokasi Worker juga tidak diatur dekat Neon (us-east-2).

### MEDIUM

1. **Akun baru bisa mendapat dua workspace** bila dua permintaan pertama datang bersamaan (dua tab) —
   `src/lib/account/bootstrap.ts:31-44`. Tes bersamaan yang ada tidak mencakup akun baru. (code dan database)
2. **Pembuat workspace bisa mendaftarkan ulang dirinya sebagai admin** setelah dikeluarkan —
   `db/migrations/0003_workspace_access.sql:8`.
3. **Admin terakhir bisa keluar atau menurunkan perannya**, sehingga workspace tanpa admin —
   `db/migrations/0003_workspace_access.sql:9-10`.
4. **Tidak ada penanda tunggu saat berpindah halaman** — tidak ada `loading.tsx`; tautan masuk, daftar, dan beranda
   tidak memberi tanda; setelah login dan keluar layar kosong sampai halaman tujuan siap. (react dan performa)
5. **Tidak ada halaman galat berbahasa Indonesia** (`error.tsx`, `not-found.tsx`); kegagalan database di beranda
   menampilkan halaman galat bawaan.
6. **Tepi kolom isian terlalu pucat** — `src/app/globals.css:30`. `--input` sekitar 1,6:1 terhadap latar; WCAG
   meminta minimal 3:1 untuk batas kontrol.
7. **`/masuk` dan `/daftar` menunggu Neon Auth sebelum menampilkan formulir**, padahal pengunjung hampir pasti belum
   login — `src/app/masuk/page.tsx:9`, `src/app/daftar/page.tsx:9`.
8. **Hasil pembuatan akun tidak di-cache** — `src/app/beranda/page.tsx:16`.
9. **Skrip uji model tidak tahan galat dan tanpa batas waktu** — `evals/uji-summary.mjs:52-57`.

### LOW

1. Belum ada header keamanan (CSP, `frame-ancestors`, `nosniff`) dan `Cache-Control: no-store` di halaman berlogin.
2. Fungsi tinggi batang gelombang terduplikasi di `specimen.tsx` dan `auth-shell.tsx`.
3. Pesan galat Neon Auth yang tidak dikenal tampil apa adanya dalam bahasa Inggris — `auth-form.tsx:33-39`.
4. Teks tombol "Sedang masuk…" tidak diumumkan ke pembaca layar, dan fokus hilang saat tombol dinonaktifkan.
5. Hasil `select` di `bootstrap.ts` didestrukturisasi tanpa pemeriksaan; `noUncheckedIndexedAccess` mati.
6. `JSON.parse` fixture uji tanpa penanganan galat — `evals/uji-summary.mjs`.
7. `skipLibCheck` aktif — praktik umum, tidak perlu diubah.
8. Ukuran bundel client wajar (chunk terbesar sekitar 68 KB gzip); font di-host sendiri oleh vinext.

### Masih berlaku dari gate sebelumnya (risiko yang diterima)

- Pendaftaran terbuka tanpa verifikasi email (keputusan pemilik proyek, 14 November 2026).
- Koneksi aplikasi memakai peran pemilik database lalu berpindah ke `app_user`; dipisah sebelum dibuka ke pengguna luar.

### Audit paket produksi

1 kritis di `better-auth` (pembatas laju pada adapter Drizzle) yang ikut terpasang bersama `@neondatabase/auth`;
aplikasi tidak menjalankan server Better Auth sendiri. Tinggi: `zod` versi bawaan `@neondatabase/auth`, `vite`
(server pengembangan), dan dua paket Neon Auth karena ketergantungan tadi. Belum diperbarui; Neon Auth masih beta.

### Terverifikasi aman

- Sesi diperiksa di server sebelum data dibaca, dan id pengguna hanya berasal dari sesi server.
- Tidak ada rute sementara yang tertinggal, rahasia ter-commit, `console` di `src/`, atau HTML mentah.
- Hak `GRANT` tabel lama tetap benar setelah hak otomatis dicabut.
- Galat penyedia AI dibungkus dengan penanda coba-ulang, dan timer dibersihkan.
- `prefers-reduced-motion` dihormati; kontras teks utama memenuhi 4,5:1.

## Langkah berikutnya

1. Penanda loading dan kecepatan muat (HIGH 2 sampai 4, MEDIUM 4, 7, 8): dikerjakan sekarang atas permintaan
   pemilik proyek.
2. Keamanan database (HIGH 1, MEDIUM 1 sampai 3): butuh persetujuan pemilik proyek, sebelum deploy berikutnya.
3. Halaman galat, kontras kolom isian, dan sisa LOW: sebelum Fase 1 selesai.

## Tindak lanjut 14 November 2026 (penanda loading dan kecepatan)

Dikerjakan atas permintaan pemilik proyek. Tahap 1 diulang dan lulus: 17 tes unit, 26 tes database terhadap
Neon, build. Review paralel belum diulang atas perubahan ini.

| Temuan | Status |
|---|---|
| HIGH 2 (beranda tanpa penanda) | Diperbaiki: `loading.tsx` untuk beranda, masuk, dan daftar; kerangka halaman tiba sekitar 80 ms sementara isinya menyusul |
| HIGH 3 (pembuatan akun di setiap muat) | Diperbaiki: akun dibaca dulu dengan `readAccount`; `ensureAccount` hanya saat kunjungan pertama |
| HIGH 4 (koneksi baru tiap muat) | Diperbaiki untuk pembacaan: `readAsUser` memakai satu permintaan HTTP, tanpa WebSocket. Penulisan tetap lewat `withUser` |
| MEDIUM 4 (tautan dan tombol tanpa tanda) | Diperbaiki: spinner di tautan halaman depan dan formulir, tombol masuk, daftar, dan keluar |
| MEDIUM 7 (masuk dan daftar menunggu Neon Auth) | Diperbaiki: tanpa cookie sesi, pengecekan ke Neon Auth dilewati |
| MEDIUM 8 (akun tidak di-cache) | Tidak di-cache, tetapi pembacaannya kini satu permintaan |
| LOW 4 (status tombol tidak diumumkan) | Diperbaiki: `aria-live` untuk teks tunggu |
| HIGH 1, MEDIUM 1 sampai 3, 5, 6, 9, LOW lain | Belum |

Ukuran dari laptop pengembang ke Neon (us-east-2), median 5 kali: membaca akun turun dari 2.903 ms
(`ensureAccount`) menjadi 236 ms (`readAccount`). Pengecekan sesi ke Neon Auth masih 716 sampai 925 ms per muat
beranda dan sekarang menjadi sisa waktu tunggu terbesar. Angka di Cloudflare akan berbeda.

Vonis tetap **NO-GO** karena HIGH 1 belum diperbaiki.

## Tindak lanjut 14 November 2026 (keamanan database)

Dikerjakan atas persetujuan pemilik proyek. Tahap 1 diulang dan lulus: 17 tes unit, 33 tes database terhadap
Neon, build. Diperiksa ulang oleh database-reviewer dan security-reviewer; code-reviewer, typescript-reviewer,
react-reviewer, dan performance-optimizer belum diulang atas perubahan sejak `c761c6b`.

| Temuan | Status |
|---|---|
| HIGH 1 (fungsi bisa dikelabui lewat tabel sementara) | Tertutup: nama tabel lengkap dengan schema, `search_path = pg_catalog, pg_temp`, dan peran aplikasi tidak bisa membuat tabel sementara (migrasi 0004) |
| MEDIUM 1 (workspace ganda) | Tertutup: pembuatan akun diserialkan dengan advisory lock per pengguna |
| MEDIUM 2 (pembuat mendaftar ulang sebagai admin) | Tertutup: hanya saat workspace masih kosong (migrasi 0005) |
| MEDIUM 3 (admin terakhir keluar) | Tertutup: pemicu menolak; perubahan admin per workspace diantrekan (migrasi 0006); pengguna tidak bisa menghapus profilnya sendiri lewat aplikasi (migrasi 0007) |

Temuan dari review ulang dan statusnya:

- [MEDIUM] Admin terakhir bisa meninggalkan workspace dengan menghapus akunnya — **tertutup** (migrasi 0007).
- [LOW] Dua admin yang turun bersamaan bisa sama-sama lolos — **tertutup** (migrasi 0006, dengan tes).
- [LOW] Tes belum mencakup hapus workspace dan admin bersamaan — **tertutup** (tiga tes baru).

Keputusan yang tercatat: penghapusan akun belum ada di aplikasi. Saat dibuat, ia harus berjalan lewat prosedur
khusus yang memastikan workspace yang ditinggalkan masih punya admin.

## Vonis terbaru: GO dengan catatan

Tidak ada lagi temuan CRITICAL atau HIGH yang terbuka. Yang tersisa: MEDIUM 5 (halaman galat), MEDIUM 6 (kontras
tepi kolom isian), MEDIUM 9 (skrip uji model), dan LOW 1 sampai 3, 5, 6. Empat agent yang belum diulang sebaiknya
dijalankan lagi sebelum deploy berikutnya.

## Review ulang empat agent — 14 November 2026 (sebelum deploy)

code-reviewer, typescript-reviewer, react-reviewer, dan performance-optimizer dijalankan ulang atas perubahan
sejak `c761c6b`. Tidak ada temuan CRITICAL atau HIGH. Ketiga HIGH performa lama dinyatakan **tertutup**.

| Temuan | Status |
|---|---|
| [MEDIUM] Deteksi cookie sesi tanpa tes dan bergantung pada nama internal paket | Diperbaiki: `src/lib/auth/session-cookie.ts` mencocokkan nama persis, dengan tes yang juga mengunci nama itu terhadap isi paket |
| [MEDIUM] Tes isolasi `readAsUser` tidak membuktikan apa-apa | Diperbaiki: tes kini memakai dua pengguna dan memastikan data pengguna lain tidak terlihat |
| [MEDIUM] Kerangka masuk dan daftar tidak setinggi formulir asli | Diperbaiki: tinggi tiap baris disamakan |
| [MEDIUM] Kerangka beranda kurang baris email di HP | Diperbaiki |
| [MEDIUM] `readAsUser` secara tipe menerima query tulis | Diterima: `readOnly` transaksi yang menjaga, ada tesnya, dan dicatat di komentar |
| [MEDIUM] Sisa tunggu terbesar adalah `getSession` ke Neon Auth | Belum: cache cookie sesi (5 menit) sudah aktif bawaan; perlu diukur di produksi sebelum menaikkan TTL |
| [LOW] Hasil transaksi diambil lewat indeks tetap | Diperbaiki: mengambil hasil terakhir dan melempar galat bila hilang |
| [LOW] Asersi `as` di tes | Diperbaiki dengan type guard dan Zod |
| [LOW] Indentasi JSX halaman depan | Diperbaiki |
| [LOW] Spinner melebarkan tombol, pengumuman tunggu pembaca layar, tautan logo tanpa spinner | Belum |
| [LOW] Penempatan Worker dekat Neon, biaya kunjungan pertama | Belum; perlu diukur di produksi |

Pengecekan setelah perbaikan: 20 tes unit, 33 tes database terhadap Neon, dan build lulus. Pengguna yang sudah
masuk tetap dikenali dengan deteksi cookie yang baru (diuji di browser).

## Vonis akhir: GO dengan catatan

Tersisa MEDIUM 5 (halaman galat), MEDIUM 6 (kontras tepi kolom isian), MEDIUM 9 (skrip uji model), dan beberapa LOW.

