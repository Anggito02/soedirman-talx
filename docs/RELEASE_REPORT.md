# Release Report: Fase 3b (mode terang/gelap dan bahasa antarmuka)

- **Tanggal:** 23 November 2026
- **Commit yang diperiksa:** `8e5fd33` di branch `fase-1`. Perubahan dibandingkan `main` (`380f07c`): 72 berkas,
  +6.242 / −1.067 baris.
- **Vonis: GO dengan catatan.** Tidak ada temuan CRITICAL atau HIGH. Ada 2 MEDIUM dan beberapa LOW.

**Pembaruan sesudah gate (disetujui pemilik proyek):** kedua MEDIUM sudah diperbaiki, lihat bagian "Perbaikan".

Sesudah pemeriksaan, satu perubahan kecil atas permintaan pemilik proyek ikut di-commit bersama laporan ini:
tombol bahasa dikeluarkan dari header aplikasi, sehingga bahasa hanya diatur di Pengaturan. Halaman sebelum login
tetap punya tombol bahasa.

## Tahap 1: kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 20 berkas tes, 115 tes (91 tes DB dilewati di sini) |
| `npm run build` | Lulus |
| `npm run test:db` (hak akses di Neon) | Lulus: 11 berkas, 91 tes |
| `npx playwright test` | Lulus: 10 tes, termasuk 2 tes baru bahasa Inggris |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical |
| File rahasia di git | Tidak ada (hanya `.env.example`) |

## Tahap 2: review

| Reviewer | Vonis |
|---|---|
| code-reviewer | Ada temuan (1 MEDIUM, 1 LOW) |
| security-reviewer | Aman (2 LOW) |
| performance-optimizer | Ada temuan (1 MEDIUM, 3 LOW) |
| typescript-reviewer | Aman (LOW saja) |
| react-reviewer | Ada temuan (1 MEDIUM, sama dengan code-reviewer; 2 LOW) |
| database-reviewer | Aman (2 LOW) |

### MEDIUM

1. **Status perekam memuat teks Indonesia yang tidak diterjemahkan.** `src/components/recordings/recorder.tsx:416`
   (dilaporkan code-reviewer dan react-reviewer; sudah dicek di kode).
   - Dampak: dalam bahasa Inggris tampil "Recording. 3 parts saved to the server, 2 sedang di-upload." Teks ini juga
     dibacakan pembaca layar.
   - Penyebab: potongan `, {n} sedang di-upload` dibuat di luar `t()` lalu dikirim sebagai nilai variabel.
   - Saran: pakai dua kunci utuh, satu dengan dan satu tanpa bagian yang sedang di-upload. Kalimat "Ada … potongan
     rekaman … yang belum ter-upload" di `recorder.tsx:385` sebaiknya juga dijadikan satu kunci.
2. **Kamus Inggris ikut diunduh oleh pengguna bahasa Indonesia.** `src/lib/i18n/locales.ts:1`,
   `src/lib/i18n/client.tsx`.
   - Dampak: setiap halaman dengan komponen klien membawa kamus Inggris, sekitar 10–13 KB gzip (perkiraan, belum
     diukur), termasuk untuk pengguna yang tidak memakainya. Terasa di HP dengan jaringan lambat.
   - Saran: server mengirim kamus lewat `I18nProvider` hanya untuk bahasa `en`, dan `translator` menerima kamus
     sebagai argumen.

### LOW

- **Atribut cookie bahasa berbeda.** Server menulisnya dengan `Secure` (`src/app/api/pengaturan/bahasa/route.ts:14`),
  sedangkan klien sebelum login dan cookie tema tanpa `Secure`. Dampak praktisnya nihil. Samakan atau biarkan.
- **Tidak ada tes DB untuk `profiles.locale`.** RLS `profiles` yang ada sudah membatasi perubahan ke baris sendiri dan
  CHECK menolak nilai selain `id`/`en`, tetapi belum ada tes yang membuktikannya.
- **Rute bahasa melakukan SELECT lalu UPDATE terpisah** (`route.ts:34-37`). Dua perangkat yang menyimpan bersamaan
  bisa saling menimpa. Dampaknya hanya preferensi tampilan.
- **Anggota satu brain bisa membaca kolom `locale` sesama anggota** lewat kebijakan `profiles_brain_peers`. Tidak
  sensitif.
- **Komponen kecil menjadi client component hanya untuk terjemahan**: `skeleton.tsx` (`Skeleton` ikut terbawa) dan
  `follow-up-heading.tsx`. Sedikit JS tambahan.
- **Drag peta konsep merender ulang semua simpul di setiap gerakan pointer** (`concept-map.tsx:61`). Baru terasa di
  HP lemah dengan puluhan konsep.
- **`"typescript": "latest"` di devDependencies**, padahal tes i18n memakai compiler API TypeScript. Sebaiknya
  di-pin.
- **Pilihan tema di Pengaturan bisa tampil basi** bila halaman dibuka dari cache router setelah tema diganti lewat
  header. Tema yang tampil tetap benar. Belum dibuktikan di vinext.
- **Fallback galat "Permintaan gagal."** dilaporkan belum diterjemahkan di `status-panel.tsx:68`. Saat dicek, baris
  70 sudah memakai `t(...)`. Perlu dicek apakah ada cabang lain yang belum dibungkus.
- **Cast kecil tanpa validasi**: `CustomEvent` tema di `src/lib/theme/client.ts` dan `includes(value as Locale)`.
  Aman secara perilaku.

### Terverifikasi aman

- Rute bahasa menolak tamu (401), memvalidasi input dengan Zod, dan hanya mengubah profil sendiri lewat `withUser`.
- Nilai cookie `bahasa` dan `tema` disaring daftar nilai yang diizinkan sebelum masuk ke `<html lang class>`, jadi
  tidak ada celah injeksi.
- `t(body.error)` tidak mengisi variabel dari data server. React meng-escape hasilnya.
- Migrasi 0023, snapshot, dan journal konsisten. GRANT tingkat tabel mencakup kolom baru.
- Tidak ada kedipan tema atau peringatan hydration. `t` stabil, sehingga polling tidak dimulai ulang.
- Pembersihan perekam (MediaRecorder, Wake Lock, IndexedDB) tidak berubah dan tetap benar.
- Tidak ada perubahan di `src/lib/ai/`. Keluaran AI tetap divalidasi Zod.

## Perbaikan sesudah gate

1. **Status perekam:** kalimat dijadikan kunci utuh, satu dengan bagian yang sedang di-upload dan satu tanpa. Kalimat
   potongan yang belum ter-upload juga dijadikan satu kunci dengan `{n}` dan `{judul}`.
2. **Kamus Inggris:** `locales.ts` tidak lagi mengimpor kamus. Kamus hanya dibaca server (`messagesFor` di
   `src/lib/i18n/server.ts`) lalu dikirim lewat `I18nProvider` khusus untuk bahasa `en`. Sudah dicek di hasil build:
   teks kamus hanya ada di bundle server, tidak ada di chunk browser mana pun.

Sesudah perbaikan: `npm run check`, build, dan Playwright lulus. Tampilan Inggris (termasuk komponen klien) sudah
dicek di browser. `test:db` tidak dijalankan ulang karena perbaikan tidak menyentuh database.

## Langkah berikutnya

1. Merge `fase-1` ke `main`. Merge ke `main` sama dengan deploy produksi dan butuh persetujuan.
2. LOW bisa dikerjakan bersamaan atau ditunda. Yang paling murah: tes DB `profiles.locale` dan pin versi TypeScript.
3. Fase 3 masih menunggu uji relevansi saran koneksi dengan rekaman bertopik sama, lalu release-gate penutup.
