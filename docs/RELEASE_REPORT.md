# Release Report — Soedirman-Talx

## Putaran kedua bagian 41 (24 Desember 2026)

- **Commit:** `75e2e8c` di `fase-1`. Cakupan perbaikan: `aa38db3..75e2e8c`, migrasi `0044`–`0045` (sudah dijalankan).
- **Vonis:** **GO dengan catatan** (0 CRITICAL, 0 HIGH, 1 MEDIUM sisa, 4 LOW baru)
- **Tahap 1:** `npm run check` lulus (361), build lulus. `npm run test:db`: 169 dari 179 lulus di putaran penuh; seluruh
  kegagalan adalah galat jaringan ke Neon, dan berkas yang gagal lulus semua saat diulang (81 tes). Playwright: 14 dari 15
  di putaran pertama (tes tombol bahasa di halaman masuk kehabisan waktu saat server masih dingin), 15 dari 15 saat
  diulang. Tes database baru: kunci idempoten sama dari dua pengguna dan percobaan serentak, jatah aplikasi serentak dan
  setelah rekaman dihapus, scope yang dicabut admin (juga setelah refresh), dan pembersihan kode serta token.
- **Tahap 2:** code-reviewer, security-reviewer, database-reviewer, dan react-reviewer meninjau perbaikannya.
  - **HIGH 1 serta MEDIUM 1–7 dan 9 diperbaiki.** Migrasi `0045` memperbaiki bug di `0044` yang ditemukan tes
    (`ANY (subquery)` di `oauth_refresh`).
  - **MEDIUM 8, sebagian:** intisari kini hanya menghitung peta konsep bila mind map pembelajaran memakainya, sama dengan
    syarat `buildMindMap`. Rekaman pembelajaran yang punya bagian contoh dan belum disunting masih menghitungnya di
    setiap permintaan, seperti halaman web. Risiko galat CPU 1102 untuk rekaman pembelajaran 3 jam belum diukur di
    Workers.
  - **LOW baru:**
    1. kursor bertanggal mustahil (mis. `2026-99-99 99:99:99+00`) lolos validasi bentuk lalu menjadi 500. Pemeriksaan
       `Date.parse` lama ikut terbuang oleh perbaikan kursor;
    2. fokus jatuh ke body bila kotak secret ditutup saat formulir "Aplikasi baru" terbuka;
    3. keberhasilan menyalin secret tidak lagi diumumkan andal ke pembaca layar;
    4. fungsi `api_client_quota_left` tidak dipakai lagi (kode mati di database).
  - Temuan LOW putaran pertama yang belum disentuh tetap tercatat di bawah.
- **Langkah berikutnya:** dengan izin pemilik, merge `fase-1` ke `main`. Semua migrasi (`0040`–`0045`) sudah berjalan,
  jadi kode baru bisa langsung di-deploy. Sesudahnya: ukur intisari rekaman pembelajaran panjang, lalu LOW di atas.

## Putaran pertama bagian 41

- **Tanggal:** 24 Desember 2026
- **Commit:** `68825ef` di `fase-1`, dibandingkan dengan `ec633bd` (produksi)
- **Cakupan:** PLAN bagian 41 tahap 1–3: peran admin dan halaman `/admin`, akun nonaktif (`set_app_user`), OAuth 2.0
  (persetujuan, token, pencabutan, "Aplikasi terhubung"), dan API v1 (rekaman, potongan, status, intisari, OpenAPI).
  Migrasi `0040`–`0043` sudah dijalankan di database bersama.
- **Vonis:** **NO-GO** (0 CRITICAL, 1 HIGH, 9 MEDIUM, 13 LOW)

Laporan sebelumnya (bagian 40 dan tata letak halaman rekaman) ada di `git show 1e0aaeb:docs/RELEASE_REPORT.md`.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 360 tes |
| `npm run build` | Lulus |
| `npm run test:db` | 170 dari 175 lulus. Kelima kegagalan adalah galat jaringan ke Neon ("fetch failed", "non-101 status code"); kelima berkasnya diulang dan lulus semua (71 tes) |
| `npx playwright test` | Lulus: 15 tes, termasuk penolakan tamu untuk rute admin, OAuth, dan v1 |
| `npm audit --omit=dev` | 0 critical, 8 high, 14 moderate. Kedelapan high sama dengan laporan sebelumnya: satu celah `domutils` lewat rantai UI `@neondatabase/auth`, tidak ada di build server |
| `git ls-files` rahasia | Bersih (hanya `.env.example`) |

Uji ujung ke ujung di server lokal dengan aplikasi uji sementara (sudah dihapus beserta rekaman, audio, izin, dan
tokennya): halaman persetujuan, tukar kode, kode dipakai ulang mencabut tokennya, "Cabut izin" di Pengaturan, membuat
rekaman dengan `Idempotency-Key`, unggah WAV, penolakan isi bukan audio, status, daftar, intisari tanpa summary (409),
dan label "Direkam lewat …". `finish` tidak dipanggil supaya jatah AI tidak terpakai.

## Tahap 2 — Review

| Agent | Vonis |
|---|---|
| code-reviewer | 1 HIGH, 3 MEDIUM, 4 LOW |
| security-reviewer | 3 LOW; tidak ada celah CRITICAL, HIGH, atau MEDIUM |
| performance-optimizer | 2 MEDIUM, 2 LOW |
| typescript-reviewer | 1 HIGH, 1 MEDIUM, 5 LOW |
| react-reviewer | 3 MEDIUM, 4 LOW |
| database-reviewer | 1 HIGH, 3 MEDIUM, 2 LOW |

Temuan yang sama digabung dan diberi tingkat tertinggi yang dilaporkan.

## Temuan

### HIGH

1. **`Idempotency-Key` bisa menghasilkan galat 500** — `db/migrations/0043_recordings_api_client.sql:5`,
   `src/lib/recordings/store.ts:39`. Indeks unik hanya `(client_id, client_request_id)`, padahal pencarian ulang
   menyaring pemilik. Dua pengguna satu aplikasi yang memakai kunci sama, atau dua percobaan serentak, kena pelanggaran
   unik yang tidak ditangani. Saran: migrasi baru dengan indeks unik `(client_id, owner_id, client_request_id)`, kunci
   per aplikasi sebelum mencari, dan pelanggaran unik dibaca ulang sebagai rekaman yang sudah ada.

### MEDIUM

1. **Scope yang dicabut admin tetap berlaku pada token lama** — `oauth_resolve_access` (0041), `oauth_refresh` (0042).
   Saran: iriskan scope token dengan scope aplikasi saat ini.
2. **Kode dan token OAuth tidak pernah dibersihkan** — tiap refresh menambah 2 baris; perkiraan ~0,7 GB per tahun untuk
   100 koneksi aktif, melebihi 0,5 GB Neon gratis. Saran: fungsi pembersih yang dipanggil Cron yang sudah ada.
3. **Jatah harian aplikasi bisa dilewati** — dihitung tanpa kunci (permintaan serentak lolos), dan rekaman yang dihapus
   mengembalikan jatah. Saran: kunci per aplikasi, atau penghitung harian seperti `daily_usage`.
4. **Jawaban idempoten tidak mencerminkan rekaman asli** — `src/app/api/v1/recordings/route.ts`: `layout` dan `status`
   dihitung dari permintaan baru.
5. **Pembaruan sesi membuang alur persetujuan OAuth** — `safeLocalPath` di `src/lib/auth/next-path.ts` menolak `+` dan
   `:`, jadi pengguna yang sesinya perlu diperbarui dikembalikan ke Beranda. `safeNextPath` juga menolak `*`.
6. **Tombol "Tersalin" terbawa ke secret baru, dan tampil walau penyalinan gagal** —
   `src/components/admin/client-manager.tsx`. Secret hanya tampil sekali, jadi admin bisa kehilangannya.
7. **Fokus dan pengumuman kotak secret** — fokus jatuh ke body setelah dialog, kotak bisa di luar layar, dan
   `role="status"` ikut membacakan secret.
8. **Intisari menyusun peta konsep di setiap permintaan** — `src/lib/api-v1/recordings.ts:198`. Tiruan 3.000 segmen:
   35–60 ms CPU, berisiko galat 1102 untuk rekaman 3 jam (belum diukur di Workers; halaman web menghitung hal yang sama).
9. **Kursor daftar rekaman memotong mikrodetik** — rekaman di batas halaman bisa terlewat (jarang).

### LOW

1. Kursor buatan (mis. 36 tanda hubung) lolos validasi lalu menghasilkan 500.
2. Peta konsep tetap dihitung walau mind map hasil suntingan yang dipakai.
3. Intisari memakai 11 permintaan Neon (13 dengan `?brain=`); rekap dan seluruh transkrip ikut diambil.
4. Akun nonaktif hanya dijelaskan di Beranda dan halaman persetujuan; halaman lain menampilkan galat umum.
5. `/admin` belum ada di matcher proxy, jadi pembaruan sesi di halaman admin kembali ke Beranda.
6. Pesan "Izin admin … disimpan" tetap tampil setelah admin itu dicabut.
7. Tombol berulang ("Nonaktifkan", "Cabut", "Ubah") tanpa nama sasarannya untuk pembaca layar.
8. `code: ProblemCode | string` di `src/lib/api-v1/http.ts` menghapus pengecekan union.
9. Cast yang tidak perlu di `src/lib/admin/page.ts` dan halaman persetujuan.
10. Dokumen tidak sesuai kode: PLAN menyebut `api_client_recordings_today` (yang ada `api_client_quota_left`); OpenAPI
    belum mencantumkan 400 di beberapa rute dan `account_disabled`.
11. `base64url` dan `pgCode` ditulis dua kali (admin dan oauth).
12. FK `oauth_codes.user_id`, `oauth_codes.client_id`, dan `oauth_tokens.client_id` tanpa indeks.
13. Celah `domutils` (8 high di audit) lewat rantai UI Neon Auth, tidak terjangkau di produksi.

**Catatan pemilik:** verifikasi email di Neon Auth tidak bisa dipastikan dari kode. Bila tidak diwajibkan, `admin_grant`
lewat email bisa mengenai akun yang didaftarkan orang lain dengan email calon admin. Periksa pengaturannya di konsol
Neon.

## Langkah berikutnya

1. Pemilik memutuskan perbaikan: minimal HIGH 1, lalu release-gate ulang untuk berkas yang diubah.
2. Saran: MEDIUM 1–7 dan 9 kecil dan bisa dikerjakan sekaligus, sebagian lewat satu migrasi tambahan (`0044`). MEDIUM 8
   perlu diukur dulu dengan rekaman panjang.
3. Setelah GO dan izin pemilik, merge ke `main`. Migrasi `0040`–`0043` sudah berjalan, jadi kode baru bisa langsung
   di-deploy.
