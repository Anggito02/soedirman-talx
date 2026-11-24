# Release Report: Fase 4 bagian 2 (set uji, kebijakan data Deepgram, dan perapian)

- **Tanggal:** 24 November 2026
- **Commit yang diperiksa:** `3f4d491` di branch `fase-1`. Perubahan dibandingkan `main` (`64aa21b`): 8 commit,
  38 berkas, +1.000 / −203 baris.
- **Vonis: GO dengan catatan.** Tidak ada temuan CRITICAL atau HIGH. MEDIUM sudah diperbaiki (lihat "Perbaikan
  sesudah gate"); sisanya LOW.

Cakupan:
- **Set uji dan skor rubrik:** `npm run eval`, adaptor REST Workers AI, dan logika summary yang dipindah ke
  `summarize.ts`.
- **Kebijakan data Deepgram:** `mip_opt_out` selalu aktif.
- **Ketahanan pipeline:** `extractJson` lebih tahan, pemeriksa mutu menerima kolom kosong, dan versi instruksi naik
  ke `2026-11-23.2`.
- **Perapian temuan LOW release-gate sebelumnya.**
- **Keputusan PLAN 24 November:** uji bahasa daerah, model frontier, dan Workers Paid ditunda.

## Tahap 1: kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 132 tes (93 tes DB dilewati di sini) |
| `npm run build` | Lulus |
| `npm run test:db` (hak akses di Neon) | Lulus: 11 berkas, 93 tes |
| `npx playwright test` | Lulus: 10 tes |
| `npm audit --omit=dev` | Tetap 13 moderate, tidak ada high/critical |
| File rahasia dan hasil set uji di git | Tidak ada (hanya `.env.example`; `evals/set-uji.json` dan `evals/hasil-set-uji/` diabaikan) |
| Uji di browser | Mind map (Buka/Tutup semua), tab peta (Home/End), sinkron tema Header ↔ Pengaturan, pencarian minimal 3 huruf |

## Tahap 2: review

| Reviewer | Vonis |
|---|---|
| code-reviewer | Aman (1 LOW) |
| security-reviewer | Aman (1 LOW) |
| performance-optimizer | Hanya LOW (3) |
| typescript-reviewer | Aman (3 LOW) |
| react-reviewer | Ada temuan (1 MEDIUM, 2 LOW) |
| database-reviewer | Aman (1 LOW) |

### MEDIUM

1. **Pilihan brain di halaman rekaman bisa kehilangan status saat beberapa kotak dicentang cepat.**
   `src/app/(app)/rekaman/[id]/page.tsx:307`, `src/components/brains/recording-brains.tsx:50-67`. Ini regresi dari
   perapian LOW sebelumnya (`key={memberOf.join(",")}`).
   - Dampak: pengguna mencentang brain A lalu cepat mencentang brain B. Saat data baru A tiba, komponen dipasang ulang,
     sehingga:
     - kunci "sedang diproses" untuk B hilang selagi permintaannya masih berjalan;
     - pesan galat B bisa tidak tampil;
     - kotak B sempat melompat.
   - Saran: hapus `key`. Pilihan sementara cukup dibersihkan untuk brain yang tidak sedang diproses dan yang sudah sama
     dengan data server.

### LOW

- **`toResponseSchema` dan `qualitySchema`:** `qualitySchema` kini memuat transform, jadi `toResponseSchema` akan
  galat bila suatu saat dipasang sebagai `response_format`. Hari ini hanya dipakai di tes. Bila diaktifkan, pakai
  `z.toJSONSchema(schema, { io: "input" })`.
- **Set uji tanpa batas biaya:** tidak ada batas biaya untuk jatah bersama. `--ulang 5` pada semua rekaman bisa
  menghabiskan jatah harian, dan summary tersimpan dinilai ulang setiap jalan. Penghentian saat kuota habis bergantung
  pada teks galat Cloudflare. Saran: batas neuron dan berhenti setelah beberapa galat 429 beruntun.
- **Komentar JSDoc ganda** di atas `loadSegmentSeqs` (`src/lib/pipeline/store.ts:268`).
- **`loadKhusus` memakai `withUser`** untuk satu SELECT; `readAsUser` lebih ringan. Hanya dipanggil di jalur gagal.
- **Nama model di URL REST tidak di-encode** (`workers-ai-rest.ts:24`). Nama berasal dari konfigurasi internal.
- **Singkatan di mind map:** daftar singkatan bisa menyatukan dua kalimat bila kalimat pertama berakhir dengan
  "Ibu.", "No.", atau "dll.". Pertukaran ini diterima.
- **`key` pemilih brain bergantung urutan** `memberOf`. Selesai bersama perbaikan MEDIUM.
- **Di luar cakupan:** `members-panel.tsx:91` memakai template string `Peran ${…} gagal diubah` yang tidak lewat
  kamus terjemahan.

### Terverifikasi aman

- `summarize.ts` setara dengan logika lama di `workflow.ts`:
  - urutan panggilan, kondisi tulis ulang, dan model yang disimpan sama;
  - pemakaian dicatat segera setelah tiap panggilan;
  - jumlah panggilan AI per rekaman tidak bertambah.
- `extractJson` benar untuk string, escape, dan kurung bersarang. Bentuk data tetap divalidasi Zod.
- Deepgram: `mip_opt_out=true` di semua panggilan, sesuai PLAN bagian 19.
- Token REST hanya dikirim di header, tidak muncul di galat atau berkas hasil. Berkas set uji diabaikan git.
- Skrip set uji hanya membaca database. Koneksi pemilik DB hanya untuk menyusun daftar rekaman.
- Rute bahasa: satu UPDATE lewat `withUser`, sesuai RLS dan CHECK `profiles_locale_valid`. Ada tes DB baru.
- Tema: `useSyncExternalStore` membaca cookie dengan snapshot stabil, jadi tidak ada hydration mismatch. Cookie
  memakai `Secure` di https.
- Pencarian minimal 3 huruf. Penanda sorotan sama di pembuat (`ts_headline`) dan pemecahnya.
- Batas server/client benar (`Skeleton` kembali menjadi komponen server). Tab peta dan mind map aksesibel. Semua teks
  baru sudah diterjemahkan.

## Perbaikan sesudah gate (disetujui pemilik proyek)

- **Pemilih brain:** `key` dihapus, jadi komponen tidak dipasang ulang.
  - Saat data server berubah, pilihan sementara dibuang hanya untuk brain yang sudah tercermin di data server dan
    permintaannya tidak sedang berjalan. Ini memakai pola React "menyesuaikan state saat props berubah", dan urutan
    `memberOf` diabaikan.
  - Diuji di browser dengan permintaan tiruan (database dipastikan tidak berubah):
    - selama berjalan, kotak terkunci;
    - saat gagal, kotak kembali dan pesan galat tampil;
    - saat berhasil, kotak tetap tercentang setelah halaman dimuat ulang;
    - elemen yang sama dipakai, tanpa render berulang.
- **Komentar JSDoc ganda** di atas `loadSegmentSeqs` dihapus (LOW).
- Sesudah perbaikan: `npm run check` (132 tes) dan Playwright (10 tes) lulus.

## Langkah berikutnya

1. Merge `fase-1` ke `main`. Merge ke `main` sama dengan deploy produksi dan butuh persetujuan.
2. LOW bisa dikerjakan bersamaan atau ditunda.
