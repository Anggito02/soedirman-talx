# Laporan Release Gate — Record to Summary

- **Tanggal:** 13 November 2026
- **Commit yang diperiksa:** `9172f61` (branch `fase-0`)
- **Lingkup:** kerangka Fase 0 (aplikasi, skema awal, lapisan AI, tes). Login, unggah, dan alur pemrosesan belum ada.

## Vonis: GO dengan catatan

Tahap 1 lulus. Tahap 2 tidak menemukan temuan CRITICAL atau HIGH: 7 MEDIUM dan 10 LOW. Tidak ada temuan yang
bisa dieksploitasi pada kode yang ada sekarang, tetapi beberapa MEDIUM harus beres sebelum fitur yang
bergantung padanya dibuat (lihat "Langkah berikutnya").

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, tes unit) | Lulus, 7 tes |
| `npm run build` | Lulus |
| `npm run test:db` (hak akses terhadap Neon) | Lulus, 6 tes |
| Tes alur utama (Playwright) | Belum ada, dijadwalkan sejak Fase 1 |
| File rahasia ter-track git | Tidak ada (hanya `.env.example`) |
| `npm audit --omit=dev` | 12 kerentanan: 1 tinggi, 9 sedang, 2 rendah |

Catatan audit: kerentanan tinggi ada di `vite` 8.3.0 (fitur `launch-editor` pada server pengembangan lokal),
yang ikut terhitung karena `vinext` bergantung padanya. Kode itu tidak berjalan di Worker yang di-deploy.
Versi `vite` dikunci oleh templat Cloudflare, jadi pembaruannya perlu diuji bersama vinext.

## Tahap 2 — Review paralel

Dijalankan: code-reviewer, security-reviewer, typescript-reviewer, react-reviewer, database-reviewer.
Dilewati: performance-optimizer, karena `src/lib/pipeline/`, `src/lib/audio/`, dan `src/components/graph/` belum ada.

### MEDIUM

1. **Transkrip kosong diterima tanpa galat** — `src/lib/ai/workers-ai.ts:25`
   Kalau Workers AI membalas tanpa `segments`, `.default([])` menghasilkan transkrip kosong dan rekaman tampak sukses.
   Saran: hapus `.default([])`, atau lempar galat bila `segments` kosong sementara `text` ada.
2. **Segmen Whisper tidak divalidasi `transcriptSegmentSchema`** — `src/lib/ai/workers-ai.ts:48-54`
   Waktu negatif atau `end < start` lolos ke `startMs`/`endMs`.
   Saran: validasi hasil pemetaan dengan `z.array(transcriptSegmentSchema)` dan syarat `endMs >= startMs`.
3. **Hasil embedding tidak dicek jumlah dan dimensinya** — `src/lib/ai/workers-ai.ts:86-90`
   Kalau jumlah vektor berbeda dari jumlah teks, vektor terpasang ke teks yang salah tanpa galat.
   Saran: lempar galat bila `data.length !== texts.length` atau dimensi tidak seragam.
4. **Kegagalan penyedia AI tidak dibungkus** — `src/lib/ai/workers-ai.ts:60,73,88`
   Batas laju, timeout, dan galat validasi keluar mentah, sehingga alur pemrosesan tidak bisa membedakan yang layak dicoba ulang.
   Saran: `AiProviderError` dengan penanda `retryable` dan nama model, plus batas waktu.
5. **Workspace dan anggotanya tidak punya kebijakan tulis** — `src/lib/db/schema.ts:40,60`
   Lewat `withUser`, workspace tidak bisa dibuat dan anggota tidak bisa melihat rekan satu workspace. Tidak ada komentar bahwa ini disengaja.
   Saran: tambahkan kebijakan tulis bersama fitur login (pembuat belum menjadi anggota saat workspace dibuat), atau catat sebagai disengaja.
6. **`brains.workspace_id` tidak diperiksa keanggotaannya** — `src/lib/db/schema.ts:72,85-89`
   Pengguna bisa membuat brain miliknya dengan `workspace_id` workspace lain. Belum bisa dibaca orang lain sekarang, tetapi akan terbawa ke workspace korban saat kebijakan brain bersama ditambahkan.
   Saran: CHECK `(type = 'collective') = (workspace_id is not null)` dan syarat keanggotaan pada `with check`.
7. **Hak tulis diberikan otomatis ke semua tabel baru** — `db/migrations/0001_app_role.sql:13-14`
   Tabel baru yang lupa mengaktifkan Row Level Security langsung terbuka untuk semua pengguna.
   Saran: GRANT per tabel di migrasinya, atau tes yang memeriksa RLS aktif di semua tabel `public`.

### LOW

1. Peran dan identitas bisa dialihkan balik oleh SQL di dalam transaksi, karena koneksi login sebagai pemilik — `src/lib/db/client.ts:27-29`. Sudah dicatat di `docs/PLAN.md` bagian 4; belum ada jalan nyata karena tidak ada SQL mentah dari pengguna.
2. `.env.example` menyebut peran aplikasi "bukan pemilik", sedangkan kode dan migrasi memakai satu `DATABASE_URL` milik pemilik — `.env.example:2`. Saran: pisahkan URL aplikasi dan URL migrasi.
3. Indeks hilang: `workspace_members(user_id)`, `brains(workspace_id)`, `brains(owner_id)` — `src/lib/db/schema.ts:53,71-72`.
4. `updated_at` tidak pernah diperbarui saat UPDATE — `src/lib/db/schema.ts:16`.
5. Tes hak akses belum mencakup `workspaces`, `workspace_members`, kueri tanpa identitas, dan ubah/hapus profil lintas pengguna — `tests/db/rls.test.ts`.
6. `rejects.toThrow()` menerima galat apa pun, termasuk koneksi putus — `tests/db/rls.test.ts:50-53,65-69`. Saran: cocokkan pesan galat Postgres.
7. Lint tidak berbasis tipe, sehingga promise yang tidak ditunggu tidak terdeteksi — `eslint.config.js:9`.
8. Galat dari `pool.end()` bisa menimpa hasil atau galat asli transaksi — `src/lib/db/client.ts:31-33`.
9. `toBase64`, kelas `WorkersAi*`, dan `withUser` tanpa identitas belum punya tes unit — `src/lib/ai/types.test.ts`.
10. `:root` di `globals.css` menyetel warna dan font dengan nilai tetap yang bersaing dengan token tema; deklarasi font di `layout.tsx` tidak diformat — `src/app/globals.css:9-12`, `src/app/layout.tsx:6`.

Satu temuan LOW dari react-reviewer tidak dimasukkan: nama `soedirman-talx` di rute kesehatan disengaja atas permintaan pemilik proyek.

### Terverifikasi aman

- Semua tabel mengaktifkan Row Level Security, dan kebijakan `workspaces` ke `workspace_members` tidak berulang maupun bocor lintas pengguna.
- `set_config('app.user_id', ...)` memakai parameter terikat, jadi tidak ada injeksi SQL. `set local` aman pada mode transaction pooling Neon.
- Rahasia tidak ter-commit dan tidak tercetak di log. `DATABASE_URL` di Cloudflare memakai binding secret.
- Panggilan penyedia AI hanya ada di `src/lib/ai/`, dan keluarannya divalidasi Zod.
- Tidak ada `any`, mode strict aktif, dan tidak ada rahasia atau kode server di komponen client.

## Langkah berikutnya

1. Sebelum fitur login dibuat: MEDIUM 5, 6, dan 7 (kebijakan workspace, pemeriksaan `workspace_id`, hak tulis tabel baru), bersama LOW 2 sampai 6.
2. Sebelum alur pemrosesan Fase 1 dibuat: MEDIUM 1 sampai 4 di lapisan AI, bersama LOW 7 sampai 9.
3. Sebelum dibuka ke pengguna luar: LOW 1 (peran login tersendiri untuk aplikasi).
4. Uji pembaruan `vite` bersama vinext untuk menutup kerentanan audit.

## Tindak lanjut 13 November 2026 (setelah vonis)

Diperbaiki atas persetujuan pemilik proyek. Tahap 1 diulang dan lulus (17 tes unit, 18 tes hak akses terhadap
Neon, build). Review paralel tahap 2 belum diulang atas perbaikan ini.

| Temuan | Status |
|---|---|
| MEDIUM 1 sampai 4 (lapisan AI) | Diperbaiki: balasan tanpa segmen ditolak, segmen dan embedding divalidasi, `AiProviderError` dengan penanda coba-ulang dan batas waktu |
| MEDIUM 5 (kebijakan tulis workspace) | Diperbaiki: pembuat workspace menjadi admin pertama, admin mengelola anggota, anggota melihat rekan |
| MEDIUM 6 (`workspace_id` pada brain) | Diperbaiki: syarat keanggotaan pada kebijakan dan CHECK jenis brain |
| MEDIUM 7 (hak tulis tabel baru) | Diperbaiki: hak otomatis dicabut, ditambah tes bahwa semua tabel mengaktifkan RLS |
| LOW 2, 3, 4, 5, 6, 8, 9 | Diperbaiki |
| LOW 1 (peran login tersendiri) | Belum, dijadwalkan sebelum dibuka ke pengguna luar |
| LOW 7 (lint berbasis tipe) | Belum |
| LOW 10 (warna tetap di `globals.css`, format font) | Belum |
| Kerentanan audit di `vite` | Belum |

## Gate login — 14 November 2026 (commit `ec1b025` ditambah perbaikan di bawah)

**Vonis: GO dengan catatan.** Tahap 1 lulus: 17 tes unit, 22 tes database terhadap Neon, build. Review paralel
dijalankan untuk kode login saja (security-reviewer dan react-reviewer); tiga agent lain tidak diulang.
Alur daftar, masuk, keluar, dan sandi salah sudah diuji di browser pada aplikasi lokal.

### MEDIUM

1. **Pendaftaran terbuka tanpa verifikasi email dan tanpa pembatasan laju** — `src/app/daftar/page.tsx`,
   `src/app/api/auth/[...path]/route.ts`. Siapa pun yang tahu alamatnya bisa membuat akun, termasuk dengan
   email orang lain atau secara massal; tiap akun menulis profil, brain, dan workspace. Data pengguna lain tetap
   aman karena RLS. **Diterima untuk sementara**: pemilik proyek memutuskan pada 14 November 2026 membiarkan pendaftaran terbuka dulu. Ditinjau lagi sebelum alamat dibagikan di luar tim (verifikasi email, undangan, atau daftar izin).
2. Promise klien login yang gagal dimuat tersimpan selamanya — `src/lib/auth/client.ts`. **Diperbaiki.**
3. Tombol Keluar beralih ke `/masuk` walau keluar gagal — `src/components/auth/sign-out-button.tsx`. **Diperbaiki.**

### LOW

1. Pesan galat server yang tidak dikenal ditampilkan apa adanya, dan "sudah terdaftar" memungkinkan menebak email terdaftar — `src/components/auth/auth-form.tsx`. Belum.
2. URL database aplikasi masih peran pemilik — sama dengan LOW 1 pada gate sebelumnya. Belum.
3. Tombol aktif lagi sebelum navigasi selesai — `auth-form.tsx`. **Diperbaiki.**
4. Nama berisi spasi saja lolos — `auth-form.tsx`. **Diperbaiki.**

### Audit paket produksi

25 kerentanan: 1 kritis, 4 tinggi. Yang kritis ada di `better-auth` (pembatas laju pada adapter Drizzle), yang
ikut terpasang sebagai ketergantungan `@neondatabase/auth`; aplikasi ini tidak menjalankan server Better Auth
sendiri, jadi jalur kode itu tidak dipakai di Worker. Yang tinggi: `zod` versi yang dibawa `@neondatabase/auth`
(kehabisan memori pada koleksi sangat besar) dan `vite` (server pengembangan). Belum ada yang diperbarui;
`@neondatabase/auth` masih versi beta.

