# Release Report: Fase 4 bagian 1 (format per jenis sesi dan mind map)

- **Tanggal:** 23 November 2026
- **Commit yang diperiksa:** `398a08a` di branch `fase-1`. Perubahan dibandingkan `main` (`ad32628`): 21 berkas,
  +1.061 / −23 baris.
- **Vonis: GO dengan catatan.** Tidak ada temuan CRITICAL atau HIGH. Ketiga MEDIUM sudah diperbaiki (lihat "Perbaikan sesudah gate"). Semula ada 3 MEDIUM (setelah temuan yang sama dari
  beberapa reviewer disatukan) dan beberapa LOW.

Cakupan: bagian khusus per jenis sesi (uji pemahaman, tema dan kutipan, pembagian tugas), rute
`POST /api/recordings/[id]/format` untuk rekaman lama, mind map, dan terjemahan teks progres pemrosesan
(docs/PLAN.md bagian 23).

## Tahap 1: kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 123 tes (91 tes DB dilewati di sini) |
| `npm run build` | Lulus |
| `npm run test:db` (hak akses di Neon) | Lulus: 11 berkas, 91 tes |
| `npx playwright test` | Lulus: 10 tes |
| `npm audit --omit=dev` | Tetap 13 moderate, tidak ada high/critical |
| File rahasia di git | Tidak ada (hanya `.env.example`) |
| Uji di browser | Bagian khusus pada rekaman pembelajaran, interview, dan rapat; mind map |

## Tahap 2: review

| Reviewer | Vonis |
|---|---|
| code-reviewer | Aman (2 LOW) |
| security-reviewer | Ada temuan (1 MEDIUM, 1 LOW) |
| performance-optimizer | Ada temuan (2 MEDIUM, 2 LOW) |
| typescript-reviewer | Ada temuan (2 MEDIUM, 3 LOW) |
| react-reviewer | Ada temuan (LOW saja) |
| database-reviewer | Ada temuan (1 MEDIUM, 2 LOW) |

### MEDIUM

1. **Rute `/format` bisa memanggil AI berkali-kali untuk rekaman yang sama.**
   `src/app/api/recordings/[id]/format/route.ts:38-58`, `src/lib/pipeline/format.ts:97`. Dilaporkan security-,
   typescript-, dan performance-reviewer.
   - Penyebab: pemeriksaan "bagian khusus belum ada" dan penyimpanannya tidak atomik, dan hasil `saveKhusus` (jumlah
     baris yang berubah) diabaikan.
   - Dampak:
     - Dua klik dari dua tab, atau beberapa permintaan serentak, masing-masing memanggil Workers AI. Hasil yang
       terakhir menimpa yang sebelumnya.
     - Bila summary berubah di tengah jalan, rute tetap membalas "selesai" tanpa ada yang tersimpan.
     - Panggilan AI berjalan langsung di dalam permintaan. Bila koneksi HP putus, biaya AI tetap terpakai.
   - Saran:
     - Simpan dengan syarat `WHERE NOT (layers ? 'khusus')` dan balas 409 bila tidak ada baris yang berubah.
     - Untuk mencegah panggilan AI ganda, klaim tugas lebih dulu (penanda "sedang disusun") sebelum memanggil AI.
2. **Rute `/format` memuat seluruh teks transkrip hanya untuk daftar nomor segmen.**
   `route.ts:46`; pola yang sama di `workflow.ts` (langkah format-jenis) dan `brain.ts`.
   - Dampak: rekaman 3–4 jam punya ribuan segmen. Teksnya ditarik dari Neon lalu dibuang, sehingga rute yang sudah
     menunggu AI makin lambat.
   - Saran: kueri ringan `select seq from transcript_segments where recording_id = …`.
3. **Belum ada tes hak akses untuk jalur tulis baru** (UPDATE `summaries.layers` lewat `jsonb_set`). `tests/db/`.
   - RLS `summaries_update` saat ini sudah benar: pengguna lain dan anggota yang hanya boleh membaca mendapat 0 baris.
     Tapi belum ada tes yang menjaganya bila kebijakan itu berubah.
   - Saran: tes untuk tiga kasus: pemilik berhasil dan lapis lain tetap utuh; pengguna lain mendapat 0 baris; anggota
     Collective Brain yang hanya boleh membaca juga mendapat 0 baris.

### LOW

- **Bagian khusus versi brain bisa hilang.** Saat summary versi brain disusun ulang dan penyusunan bagian khususnya
  gagal, bagian khusus yang lama ikut hilang (`brain.ts:164-183`). Catatan: rute `/format` hanya menyusun untuk summary
  Main Brain, jadi untuk versi brain caranya menyusun ulang versinya.
- **Komentar `sentences()` di mind map tidak sesuai perilaku**: singkatan seperti "Dr. Budi" tetap memotong kalimat
  (`mindmap.ts:27`).
- **Galat di rute `/format`:** kueri sebelum panggilan AI berada di luar `try`, sehingga gangguan Neon menghasilkan 500
  tanpa pesan. Klien tetap menampilkan pesan cadangan.
- **`khusus` yang rusak diabaikan diam-diam** oleh `.catch(undefined)`. Tombol "Tambahkan …" muncul lagi tanpa ada
  catatan di log.
- **Respons galat di klien:** `khusus-add.tsx` membaca `body.error` tanpa memeriksa bahwa nilainya teks.
- **Biaya AI:** `formatPrompt` mengirim seluruh ekstraksi, termasuk bagian yang tidak dipakai jenis sesi itu.
  Langkah ini juga dicoba ulang 2 kali, dan biayanya belum dicatat di PLAN bagian 13.
- **Tab Peta konsep/Mind map:** belum mendukung tombol Home/End, dan panelnya tanpa `tabIndex`.
- **Mind map:** belum ada tombol "Tutup semua" untuk peta yang besar di HP.
- **Kunci daftar:** memakai indeks (`key={i}`) pada daftar statis.
- **Penulisan bagian khusus mengandalkan RLS:** `saveKhusus` tidak memeriksa sendiri bahwa target adalah Main Brain
  pemilik. Saat ini tidak bisa dieksploitasi.

### Terverifikasi aman

- Pengulangan langkah Workflows aman. Bila langkah summary diulang, langkah bagian khusus selalu berjalan sesudahnya.
- Kegagalan AI tidak menggagalkan rekaman, di alur utama, versi brain, maupun rute.
- Semua panggilan AI lewat `src/lib/ai/`. Keluarannya divalidasi Zod, dan butir tanpa sumber dibuang.
- Rute `/format` hanya untuk pemilik (404 untuk yang lain). `jsonb_set` memakai parameter terikat, jadi tidak ada
  injeksi SQL.
- Tidak ada kebocoran isi Main Brain ke versi Collective Brain. Instruksi AI sudah menyatakan isi transkrip adalah data,
  bukan perintah.
- Kutipan dan nama pembicara ditampilkan sebagai teks biasa, jadi tidak ada celah XSS.
- Batas server/client benar. Peta konsep tetap berfungsi di dalam tab yang disembunyikan.
- Semua teks baru sudah diterjemahkan.

## Perbaikan sesudah gate (disetujui pemilik proyek)

1. **Panggilan AI ganda di rute `/format`:**
   - Sebelum memanggil AI, rute mengklaim penyusunan secara atomik lewat penanda `khususKlaim` (waktu klaim) di
     `layers`. Klaim hanya berhasil bila bagian khusus belum ada dan tidak ada klaim lain yang berumur di bawah
     5 menit. Permintaan kedua dibalas 409.
   - Penyimpanan bersyarat (`onlyIfMissing`) menghapus penanda klaim. Bila tidak ada baris yang berubah, rute membalas
     409, tidak lagi "selesai".
   - Bila penyusunan gagal, klaim dilepas supaya bisa dicoba lagi.
   - Seluruh isi rute kini di dalam `try`, jadi gangguan database juga menghasilkan pesan yang jelas. Klien hanya
     memakai `error` bila nilainya teks.
2. **Transkrip lengkap untuk nomor segmen:** fungsi baru `loadSegmentSeqs` hanya mengambil nomor segmen. Dipakai di
   rute `/format` dan di langkah `format-jenis` alur utama.
3. **Tes hak akses:** tes baru di `tests/db/collective.test.ts` memeriksa beberapa hal:
   - editor dan viewer Collective Brain, juga orang luar, tidak bisa mengklaim atau menulis summary pribadi pemilik;
   - klaim kedua ditolak, dan klaim yang dilepas bisa diambil lagi;
   - simpan mengisi `khusus` tanpa menyentuh lapis lain dan menghapus penanda klaim;
   - simpan bersyarat ditolak bila sudah ada.

   Masa berlaku undangan uji di berkas itu diperpanjang dari 60 detik ke 10 menit, karena tes tambahan membuat tes
   undangan berjalan lewat dari 60 detik.

Sesudah perbaikan:
- `npm run check` (123 tes), build, Playwright (10 tes), dan `test:db` (92 tes) lulus.
- Uji langsung di browser pada rekaman "Pembahasan Buku": dua POST serentak menghasilkan satu 200 dan satu 409
  ("sedang disusun"), jadi AI hanya dipanggil sekali.
- POST berikutnya dibalas 409 ("sudah ada"), dan uji pemahaman tampil di halaman.

## Langkah berikutnya

1. Merge `fase-1` ke `main`. Merge ke `main` sama dengan deploy produksi dan butuh persetujuan.
2. LOW bisa dikerjakan bersamaan atau ditunda.
3. Lanjut Fase 4: set uji dan skor rubrik, uji bahasa daerah, dan kebijakan data penyedia AI.
