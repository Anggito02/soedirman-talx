# Release Report — Soedirman-Talx

## Putaran kedua tanda pemuatan dan CI (24 Desember 2026)

- **Commit:** `1ea910d` di `fase-1`. Cakupan perbaikan: `981b79b..1ea910d`. Tidak ada migrasi.
- **Vonis:** **GO dengan catatan** (0 CRITICAL, 0 HIGH, 0 MEDIUM, 2 LOW baru)
- **Tahap 1:**
  - `npm run check` lulus (361), build lulus, audit lulus (0 high);
  - Playwright lulus (16 dari 16), termasuk tes baru yang memeriksa status 307 `/oauth/authorize` dan
    `/undangan/[token]` tanpa mengikuti pengalihan;
  - kode database tidak berubah, jadi `npm run test:db` dari putaran pertama berlaku (lulus setelah diulang).
  - Skrip pembersih diuji dengan data buatan: superadmin tes, aplikasinya, dan potongan `uji/0` tertangkap, terhapus,
    lalu tidak tersisa.
  - Uji browser: bilah muncul 5 ms setelah klik Pengaturan lalu hilang; tautan `/api/` tidak memicunya; kejadian batal
    menghentikannya. `curl` lokal: kedua halaman kembali 307.
- **Tahap 2:** react-reviewer dan database-reviewer meninjau perbaikannya. HIGH 1 dan MEDIUM 1–3 tertutup.
- **LOW baru:**
  1. `/admin` mengalihkan ke subhalaman dari `page.tsx` di bawah `loading.tsx`, jadi bagi admin hasilnya 200 lalu
     dialihkan browser. Hanya dipakai browser, jadi tidak berdampak fungsi. Tamu tetap 307 (pemeriksaan di layout).
  2. `requireAdmin()` memanggil `notFound()` di bawah `(app)/loading.tsx`, jadi non-admin kemungkinan menerima halaman
     404 berstatus 200. Tidak ada data yang bocor; belum dicek dengan akun non-admin.
  - Catatan: `/masuk` dan `/daftar` sudah lama memakai pola yang sama (bukan regresi). Daftar pengecualian di PLAN 42
    belum menyebutnya.
- LOW putaran pertama (1, 2, 4, 5) tetap tercatat di bawah; LOW 3 tertutup.
- **Langkah berikutnya:** merge `fase-1` ke `main` atas izin pemilik, lalu cek status 307 di produksi.

## Tanda pemuatan dan perbaikan CI (24 Desember 2026)

- **Commit:** `56c306a` di `fase-1`, dibandingkan dengan `2f0b794` (produksi). Cakupan: PLAN bagian 41.3 dan 42,
  skrip `scripts/bersihkan-data-uji.mjs`, override `domutils ^4.1.2`, dan dokumen. Tidak ada migrasi.
- **Vonis:** **NO-GO** (0 CRITICAL, 1 HIGH, 3 MEDIUM, 5 LOW)
- **Tahap 1:**
  - `npm run check` lulus (361 tes);
  - `npm run build` lulus;
  - Playwright lulus (15 dari 15);
  - `npm audit --omit=dev --audit-level=high` lulus (0 high, 0 critical);
  - tidak ada file rahasia yang dilacak git;
  - `npm run test:db`: 171 dari 179 lulus di putaran penuh. Seluruh kegagalan adalah galat jaringan ke Neon (`fetch
    failed`). Kesembilan berkas yang gagal lulus semua saat diulang satu per satu (103 tes). Sisa data dari putaran
    yang putus sudah dihapus: 15 profil tes, 3 aplikasi API tes, termasuk dua admin tes yang tidak tertangkap skrip
    (lihat MEDIUM 3).
- **Tahap 2:** code-reviewer, security-reviewer (AMAN), react-reviewer, typescript-reviewer, performance-optimizer,
  dan database-reviewer.

### HIGH

1. **`loading.tsx` baru mengubah redirect server menjadi redirect sisi klien di `/oauth/authorize` dan
   `/undangan/[token]`.** `src/app/oauth/authorize/loading.tsx`, `src/app/undangan/[token]/loading.tsx`.
   - **Bukti:** tamu yang membuka `/oauth/authorize?client_id=x&response_type=code` mendapat 307 ke `/masuk?next=…`
     di produksi, tetapi 200 di lokal dengan `<meta http-equiv="refresh" content="1;url=/masuk">`. `/undangan/abc` sama.
     `/admin`, `/pengaturan`, dan `/rekaman/[id]/link` tetap 307, karena pemeriksaannya ada di layout di atas
     `loading.tsx`.
   - **Dampak:** halaman persetujuan OAuth juga mengalihkan ke `redirect_uri` aplikasi lain (galat dan penolakan).
     Dengan batas Suspense, pengalihan itu menjadi 200 dan meta refresh, bukan 302/307. Klien OAuth non-browser,
     pemeriksa tautan, dan aturan OAuth tentang pengalihan lewat HTTP tidak lagi terpenuhi. Pengguna melihat kerangka
     sekitar 1 detik sebelum dialihkan.
   - **Saran:** hapus kedua `loading.tsx` itu, atau pindahkan pemeriksaan yang mengalihkan ke layout segmen, di atas
     batas pemuatan. Tambahkan tes Playwright yang memeriksa status 307 tanpa mengikuti pengalihan.

### MEDIUM

1. **Bilah kemajuan menggantung 20 detik saat mengunduh rekap suara.** `src/components/recordings/recap-panel.tsx:136`
   (dipicu `src/components/nav/navigation-progress.tsx:15-24`). Tautan "Unduh" satu origin tanpa atribut `download`,
   dan server membalas `content-disposition: attachment`, jadi alamat tidak berganti. Saran: tambahkan `download`.
2. **Bilah tetap jalan bila pengguna memilih Batal pada konfirmasi "Tetap pindah?" saat merekam.**
   `src/components/nav/navigation-progress.tsx:52-55` bersama `src/lib/recordings/leave-guard.ts:25-32`. Listener
   capture bilah terdaftar lebih dulu, jadi `preventDefault` dari leave-guard belum terlihat. Saran: leave-guard
   mengirim kejadian "batal" yang mereset bilah, atau bilah memeriksa `defaultPrevented` setelah listener lain.
3. **Skrip pembersih melewatkan sisa tes admin dan dua jenis sisa lain.** `scripts/bersihkan-data-uji.mjs:36-60`.
   - Profil tes yang punya `admin_roles` (mis. superadmin tes `admin-…-sari`) dan aplikasi buatannya (`created_by`
     terisi) dilewati tanpa pesan. Terbukti di putaran ini: dua profil admin tes dan satu aplikasi tertinggal dan
     dihapus manual.
   - Potongan palsu `uji/…` dari `collective.test.ts` dan `recordings.test.ts` dihitung sebagai audio R2, sehingga
     seluruh pembersihan batal.
   - Saran: ikutkan profil tes berpola yang admin (atau tampilkan terpisah), aplikasi yang `created_by`-nya profil
     tes, dan abaikan `r2_key like 'uji/%'` dalam hitungan penghenti.

### LOW

1. Bilah tersangkut bila pengguna mengklik B lalu, sebelum B tampil, mengklik tautan ke halaman yang sedang tampil
   (`navigation-progress.tsx:23`, `49-65`).
2. `window.location.assign` di `auth-form.tsx:80`, `sign-out-button.tsx:26`, dan `consent-buttons.tsx:29` tidak
   didahului `startNavigationProgress()`, padahal komentar `navigation-progress.tsx:9` memintanya.
3. Pengaman audio skrip pembersih tidak memeriksa `recaps.r2_key`; rekap audio tes bisa meninggalkan objek R2.
4. Skrip pembersih tidak memberi batas umur, jadi `--hapus` saat `npm run test:db` berjalan di tempat lain ikut
   menghapus fixture yang sedang dipakai.
5. Override `domutils` 3 ke 4 adalah lompatan versi mayor. Jalurnya hanya `@neondatabase/auth` → auth-ui →
   react-email, yang tidak diimpor `src/`; build dan tes lulus.

### Langkah berikutnya

Dengan persetujuan pemilik: perbaiki HIGH 1 (dan MEDIUM bila disetujui), ulang release-gate, lalu merge ke `main`.
Status 307 halaman OAuth dan undangan perlu dicek ulang setelah perbaikan, di lokal dan di produksi.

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
