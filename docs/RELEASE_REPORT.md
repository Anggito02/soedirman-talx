# Laporan Release Gate

- **Tanggal:** 16 November 2026 (putaran ketiga; putaran 1 NO-GO, putaran 2 GO dengan catatan)
- **Commit:** `0fbcbdd` (cabang `fase-1`), ditambah perubahan yang belum di-commit: summary brain, guard saat
  merekam, perbaikan temuan putaran 1 dan 2 (migrasi 0012 dan 0013, perekam, klaim atomik, dependency,
  Playwright, transkripsi paralel). Yang diperiksa adalah kode di working tree.
- **Cakupan:** Fase 1 (rekam, unggah, pipeline, pemisahan pembicara, rekap suara) dan Fase 2 bagian 1 dan 2
  (Private Brain, summary brain).

## Vonis: GO dengan catatan

Tahap 1 lulus seluruhnya; tahap 2 tidak menemukan CRITICAL maupun HIGH. Kelima MEDIUM putaran 2 diverifikasi
benar oleh pemeriksa. Tersisa 2 MEDIUM baru (di bawah) dan LOW. Vonis berlaku untuk kode yang belum di-commit.
Belum teruji: login dengan `better-auth` yang dinaikkan lewat `overrides`, rekam dengan mikrofon sungguhan,
transkripsi paralel dengan rekaman standalone sungguhan, dan tes alur dengan login.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, 76 tes unit) | Lulus |
| `npm run build` | Lulus |
| `npm run test:db` (48 tes hak akses, Neon) | Lulus (dijalankan setelah perbaikan putaran 2) |
| `npx playwright test` | Lulus (5 tes tanpa login) |
| `npm audit --omit=dev` | Tanpa critical/high; 21 temuan (8 low, 13 moderate) |
| Berkas rahasia ter-track di git | Aman. Hanya `.env.example`. |

## Tahap 2 — Temuan

Pemeriksa keamanan: AMAN. Performa: AMAN. Pipeline, TypeScript: hanya LOW. React dan database: satu MEDIUM masing-masing.

### MEDIUM

1. **Pesan galat keliru bila IndexedDB gagal lalu unggah gagal** — `src/components/recordings/recorder.tsx:317` (juga :159, :200)
   Hasil `savePending` (false saat gagal) diabaikan, sehingga pengguna diberi tahu "rekaman aman tersimpan di
   perangkat" padahal potongan itu hilang dan tombol pemulihan tidak muncul.
   Saran: simpan hasilnya, teruskan ke `enqueueUpload`, dan tampilkan pesan berbeda bila unggah gagal tanpa salinan lokal.
2. **`compactSpeakers` bisa menukar nama pembicara yang sudah diberikan pengguna saat rekaman diproses ulang** — `src/lib/pipeline/store.ts:310-321`
   Hanya `transcript_segments` yang dinomori ulang; `recording_speakers` (nama, summary) tetap berkunci nomor lama.
   Contoh {1,3} menjadi {0,1}: nama lama menempel ke pembicara yang salah. Eksekusi pertama aman. Tidak ada
   kebocoran lintas pengguna.
   Saran: nomori ulang `recording_speakers` dengan pemetaan yang sama, atau lewati kompaksi bila sudah ada nama; tambahkan tesnya.

### LOW

- Tidak ada tes DB untuk DELETE rekaman yang membersihkan summary brain, termasuk bahwa brain lain tidak ikut terhapus.
- Penyusunan summary brain yang sedang berjalan bisa menulis ulang isi rekaman yang baru dihapus (kecil kemungkinannya).
- Teks progres transkripsi paralel bisa melompat mundur; satu potongan gagal tidak membatalkan saudaranya (`Promise.all`).
- `compactSpeakers` menulis ulang semua baris; tambahkan `and t.speaker is distinct from m.n - 1`.
- Komentar `MIN_SPEAKER_WORDS` salah tempat (`workflow.ts:60-66`).
- Kegagalan IndexedDB tanpa peringatan ke pengguna; `removePending` gagal memunculkan potongan lagi; `stop()` diam bila `recordingIdRef` null.
- Wake Lock bocor bila `start()` berlangsung saat unmount; polling `brain-summary-panel` dan `recap-panel` tanpa batas.
- Rekaman kosong tertinggal bila halaman ditinggalkan tepat setelah `createRecording`.
- Audio R2 bisa yatim bila penghapusan R2 gagal setelah baris DB terhapus (disengaja, hanya biaya).
- `logUsage` di langkah yang bisa diulang; transkrip dimuat berulang di langkah pembicara; `getBrain` tanpa batas.
- Tidak ada pemeriksaan `Origin` pada rute yang mengubah data; dependency memakai `latest`; `@neondatabase/auth` dan
  `better-auth` pra-rilis.
- Trigger `brains_type_immutable` hanya di migrasi SQL; tes DB belum menguji UPDATE `brain_summaries.brain_id` lintas pengguna.
- Dari putaran 1, belum diperbaiki: tidak ada batas jumlah Private Brain; `.dev.log` belum di `.gitignore`;
  galat parse skema ditelan tanpa log.

## Perbaikan setelah putaran ketiga (16 November 2026)

Kedua MEDIUM sudah diperbaiki; `check`, `build`, dan `test:db` (50 tes) lulus. Release-gate belum dijalankan ulang.

1. Perekam: `savePending` yang gagal kini diteruskan ke `enqueueUpload`; bila unggah juga gagal, pesan menyatakan
   bagian itu hilang dan tidak ada tombol pemulihan palsu (`recorder.tsx`, `lostRef`).
2. `compactSpeakers` mempertahankan nama pembicara hanya bila himpunan nomor pembicara sama persis dengan
   sebelumnya; bila berubah, nama dan ringkasan dikosongkan (lebih baik hilang daripada menempel ke orang lain).
   UPDATE juga melewati baris yang sudah rapi. Tesnya ditambahkan.
3. Logika hapus summary brain dipindah ke `dropBrainSummariesFor` (`brain-store.ts`) dan dipakai rute DELETE
   rekaman; tes DB baru memastikan summary brain milik rekaman lain tidak ikut terhapus.

## Ringkasan jumlah

| Tingkat | Jumlah |
|---|---|
| CRITICAL (kode aplikasi) | 0 |
| HIGH (kode) | 0 |
| HIGH/CRITICAL (dependency) | 0 |
| MEDIUM | 2 |
| LOW | sekitar 17 |

## Langkah berikutnya

1. Perbaiki MEDIUM 1 dan 2, dan tambahkan tes DELETE rekaman.
2. Coba login, daftar, rekam sungguhan, dan satu rekaman standalone sekali; tambahkan Playwright dengan akun uji.
3. Commit, lalu tutup Fase 1 dan Fase 2 setelah kriteria "Selesai jika" teruji.
