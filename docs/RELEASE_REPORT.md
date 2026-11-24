# Release Report — Soedirman-Talx

- **Tanggal:** 24 November 2026
- **Commit dasar:** `b2bde1f` (branch `fase-1`) ditambah perubahan link berbagi yang belum di-commit saat pemeriksaan.
- **Cakupan:** semua perubahan sejak `main`:
  - perbaikan rekaman panjang (alur berantai, proses ulang rekaman macet, pesan kuota AI);
  - jeda saat merekam;
  - pilih brain di Rekam dan Upload;
  - link berbagi publik (docs/PLAN.md bagian 27).

## Vonis: GO dengan catatan

Tidak ada temuan CRITICAL atau HIGH, dan Tahap 1 lulus. Ada 6 temuan MEDIUM yang sebaiknya diperbaiki sebelum
merge ke `main`, terutama M1 (batas 30 hari bisa dilewati) dan M2–M3 (risiko pemrosesan ganda).

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 143 tes, 100 dilewati (tes DB) |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 12 berkas, 100 tes, termasuk 7 tes baru `share-links.test.ts` |
| `npx playwright test` | Lulus: 12 tes |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical |
| File rahasia ter-track git | Tidak ada |

## Tahap 2 — Temuan

### MEDIUM

> **Status 24 November 2026:** keenam temuan sudah diperbaiki di `fase-1`, atas persetujuan pemilik. Ringkasan:
> - M1: aturan baris `share_links_create` menghitung batas dari `now()` (migrasi `0025`, sudah berlaku di database).
>   Saran GRANT per kolom tidak dipakai karena Drizzle selalu menulis semua kolom.
> - M2: ambang "macet" menjadi 45 menit.
> - M3: id instance lanjutan `<id instance pertama>-h<hop>`; bila sudah ada, instance itu dipakai lagi.
> - M4: segmen, catatan pemakaian, dan progres per potongan disimpan dalam satu transaksi.
> - M5: versi Collective Brain paling banyak 5 per instance.
> - M6: respons API panel Bagikan divalidasi dengan skema Zod bersama (`src/lib/share/api.ts`).
>
> Perbaikan ini belum diperiksa ulang oleh `release-gate`.

1. **Batas 30 hari link berbagi bisa dilewati lewat `created_at`.**
   - Lokasi: `db/migrations/0024_share_links.sql:14,35` (database-reviewer).
   - Masalah: `GRANT INSERT` berlaku untuk semua kolom. CHECK `expires_at <= created_at + 30 hari` bisa diakali dengan
     mengisi `created_at` di masa depan, sehingga link berlaku jauh lebih lama.
   - Saran: batasi INSERT ke kolom tertentu (tanpa `id`, `created_at`, `view_count`), atau bandingkan dengan `now()`.
     Tambahkan tesnya.
2. **Status "macet" 30 menit bisa memicu pemrosesan ganda.**
   - Lokasi: `src/app/api/recordings/[id]/retry/route.ts:21-31`, `workflow.ts:66` (code-reviewer).
   - Masalah: langkah transkripsi boleh berjalan 30 menit per percobaan, sampai 3 kali. Rekaman sangat panjang yang
     masih ditranskripsi sudah tampil "macet". Menekan "Proses ulang" menjalankan rantai kedua: Deepgram dibayar dua
     kali dan transkrip bisa saling menimpa.
   - Saran: naikkan ambang (mis. 100 menit), atau tolak instance kedua dengan id yang pasti per rekaman.
3. **Langkah "lanjutkan" tidak aman diulang.**
   - Lokasi: `src/lib/pipeline/workflow.ts:119-123` (code-reviewer).
   - Masalah: id instance lanjutan memakai `Date.now()` di dalam `step.do`. Bila langkahnya diulang setelah instance
     sempat dibuat, terbentuk dua rantai yang memproses rekaman yang sama.
   - Saran: id deterministik, mis. `${recordingId}-h${hop + 1}`. Galat "id sudah ada" dianggap berhasil.
4. **Hop transkripsi 6 potongan memakai ±36 dari 50 permintaan keluar.**
   - Lokasi: `src/lib/pipeline/workflow.ts:186-239` (performance-optimizer).
   - Masalah: percobaan ulang AI bisa mendekatkannya ke batas.
   - Saran: hapus `updateRecording` per potongan, dan gabungkan `logUsage` ke transaksi penyimpanan segmen.
5. **Langkah `versi-brain` tidak dibatasi jumlah brain.**
   - Lokasi: `src/lib/pipeline/workflow.ts:391-395` (performance-optimizer).
   - Masalah: hop terakhir memakai ±14 + 2N permintaan, dan baru melewati batas pada sekitar 18 Collective Brain.
   - Saran: batasi per hop (mis. 5), atau jadikan instance tersendiri.
6. **Respons API di panel Bagikan di-cast tanpa validasi.**
   - Lokasi: `src/components/recordings/share-panel.tsx:40,46,88` (typescript-reviewer).
   - Saran: validasi dengan skema Zod bersama.

### LOW

- **Link berbagi:**
  - Halaman publik menulis `view_count` di setiap kunjungan tanpa pembatas laju. Bisa dipasang rate limit Cloudflare
    untuk `/bagikan/*` (security, performance).
  - `purge_share_links` dan `open_share_link` bisa dipanggil semua `app_user`. Tidak berbahaya, karena hanya menghapus
    link yang memang sudah mati (security, database).
  - Tidak ada indeks `share_links (brain_id, recording_id)` dan `created_by` (database).
  - Dua pembicara bernama sama mendapat satu label saat disamarkan. Nama tidak bocor (code).
- **Panel Bagikan:**
  - Efek pemuatan daftar link tanpa penanda batal (react).
  - Pesan galat dari server yang tidak ada di kamus tampil dalam bahasa Indonesia (react).
- **Alur pemrosesan dan AI:**
  - Galat kuota AI masih dicoba ulang dua kali oleh Workflows sebelum gagal (code).
  - Beberapa `console.error` lama mencatat objek galat utuh: `workflow.ts:332`, `brain.ts:175`,
    `format/route.ts:75` (security).
  - Cast ganda `AI as unknown as AiRunner` di tiga tempat (typescript).
  - Langkah pembicara membaca seluruh transkrip berulang kali (performance).
  - `findBrainCandidates` tidak memakai indeks HNSW untuk brain yang sangat besar (performance).
- **Lain-lain:**
  - `scheduled` tanpa tipe kembalian eksplisit (typescript).
  - `extractJson` meneruskan `SyntaxError` tanpa konteks (typescript).

### Terverifikasi aman (ringkas)

- **Akses data:**
  - Aturan hak akses 1–9 dijaga RLS.
  - Link berbagi hanya untuk summary dasar (oleh pemilik) atau versi Collective Brain. Private Brain dan Main Brain
    tidak bisa dibagikan.
  - Token disimpan sebagai hash, dan link yang tidak berlaku tampil sama.
  - Jalur anonim tidak bisa membaca baris tabel. Fungsi SECURITY DEFINER memakai `search_path` aman.
- **Salinan link:** tanpa transkrip dan audio, divalidasi Zod saat dibuat dan dibuka, dan ukurannya dibatasi.
- **Pembuatan rekaman:** `brainIds` difilter `brain_role` owner/editor (aturan 4).
- **Perekam:** jeda, lanjut, berhenti saat jeda, dan pembersihan saat halaman ditinggalkan benar.
- **Alur pemrosesan:** tahap yang sudah tersimpan dilewati, dan `MAX_HOPS` membatasi rantai.
- **Log:** log baru tidak mencetak rahasia.
- Folder `src/components/graph/` belum ada.

## Langkah berikutnya

1. Perbaiki MEDIUM 1–3 (keamanan batas waktu dan pemrosesan ganda), lalu 4–6, dengan persetujuan pemilik proyek.
2. Merge ke `main` (deploy) setelah disetujui.
3. Setelah deploy:
   - pastikan Cron Trigger `17 3 * * *` terdaftar di dasbor Cloudflare;
   - uji link berbagi dari HP;
   - uji jeda di HP;
   - jalankan "Proses ulang" untuk rekaman 53 menit setelah jatah AI pulih.
