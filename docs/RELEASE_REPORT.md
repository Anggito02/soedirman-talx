# Laporan Release Gate

- **Tanggal:** 17 November 2026 (putaran keempat, sebelum merge ke `main`; putaran 1 NO-GO, 2 dan 3 GO dengan catatan)
- **Commit:** `39fb883` (cabang `fase-1`), termasuk potongan ketiga (kamus istilah, koreksi transkrip) dan keempat
  (preferensi dan umpan balik summary).
- **Cakupan:** Fase 1 dan Fase 2 bagian 1 sampai 4.

## Vonis: GO dengan catatan

Tahap 1 lulus (`npm run check` 85 tes, `npm run build`, Playwright 7 tes, audit produksi tanpa critical/high:
13 moderate; `test:db` 59 tes lulus pada commit yang sama sebelum gate). Tahap 2 (lima pemeriksa) tidak menemukan
CRITICAL maupun HIGH. Pemeriksa keamanan: AMAN, termasuk kesiapan deploy (rahasia hanya lewat `bindings.secret()`,
hanya `.env.example` ter-track).

### MEDIUM (belum diperbaiki, tidak menghalangi merge)

1. **Membatalkan koreksi transkrip "mempelajari" kebalikannya** — `src/app/api/recordings/[id]/segments/[seq]/route.ts:31,37`
   Mengembalikan teks ke aslinya tetap menjalankan `learnFromCorrection(shown, text)`, sehingga ejaan salah masuk
   kamus Main Brain dan dikirim sebagai petunjuk Whisper. Saran: lewati pembelajaran bila `text === segment.text`.
2. **Komponen menyalin prop ke state** — `summary-feedback.tsx`, `segment-text.tsx`: setelah summary disusun ulang,
   penilaian lama tetap tampil. Saran: beri `key` yang berubah menurut versi data.
3. **Fokus keyboard hilang** setelah Simpan/Batal koreksi, kirim catatan, dan hapus istilah.
4. **Polling `brain-summary-panel.tsx`**: `response.json()` tanpa penanganan galat, permintaan bisa tumpang tindih,
   tanpa batas waktu.
5. **Status "Menyusun…" tidak diumumkan** ke pembaca layar (`role="status"`/`aria-live`).

### LOW

- Pemakaian AI tercatat ganda saat langkah `susun` brain diulang (`brain.ts:53-57`).
- Batas 10 ejaan lain di kamus tidak deterministik dan array teks dirakit dari `JSON.stringify` (`glossary/store.ts`).
- Mutasi yang gagal (non-RLS) dibalas 404 tanpa log; tidak ada batas jumlah istilah per brain atau rate limit tulis.
- Klik ganda cepat pada glossary/umpan balik, label "Tersimpan." tidak dihapus saat form diubah, hapus istilah serentak.
- Dari putaran sebelumnya: Wake Lock bocor saat unmount, rekaman kosong bila halaman ditinggalkan setelah
  `createRecording`, tidak ada pemeriksaan `Origin`, dependency `latest`, `@neondatabase/auth` dan `better-auth`
  pra-rilis (override), tidak ada batas jumlah Private Brain.

Belum teruji: login dengan `better-auth` yang dinaikkan, rekam dengan mikrofon sungguhan, transkripsi paralel dengan
rekaman standalone sungguhan, tampilan panel kamus/preferensi/umpan balik di browser, dan alur dengan login.
