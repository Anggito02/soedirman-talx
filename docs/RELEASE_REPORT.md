# Release Report — Soedirman-Talx

## Putaran ketiga: tata letak halaman rekaman (23 Desember 2026)

- **Commit:** `da843e4` di `fase-1`, dibandingkan dengan `db6ddfe` (produksi). Cakupan `4c9d315..da843e4`: brain, saran
  koneksi, dan rekap suara di bawah Inti; penilaian summary di paling bawah; tab Brain dan Rekap dihapus; bar lama
  bicara di tab Pembicara sejajar.
- **Vonis:** **GO dengan catatan** (0 CRITICAL, 0 HIGH, 2 LOW baru)
- **Tahap 1:** `npm run check` lulus (339), build lulus, `npm run test:db` lulus (154), Playwright lulus (14), tidak
  ada file rahasia ter-track. Uji browser lokal: urutan Inti → brain → saran koneksi → rekap suara → navbar → tab →
  penilaian summary benar, dan ketiga bar lama bicara mulai di posisi yang sama.
- **Audit dependency:** `npm audit --omit=dev` kini 8 high dan 14 moderate (kemarin 0 high), karena advisory baru.
  Kedelapan high berasal dari satu celah `domutils` (CPU berlebihan pada HTML bertingkat dalam), lewat rantai
  `@neondatabase/auth` → `@neondatabase/auth-ui` → `@daveyplate/better-auth-ui` → `@react-email/*` → `html-to-text`.
  Paket-paket itu tidak ada di build server (`dist`) dan tidak dipakai kode `src`, jadi tidak terjangkau di produksi.
  Perbaikannya butuh versi mayor `@neondatabase/auth`. Dicatat sebagai LOW; ditinjau lagi saat pembaruan Neon Auth.
- **Tahap 2:** code-reviewer dan react-reviewer, sesuai cakupan perubahan tampilan saja (tanpa API, database, atau
  pemrosesan). Keduanya tanpa CRITICAL, HIGH, atau MEDIUM. Satu LOW yang sama: asersi tes tertulis dua kali di
  `src/lib/prefs/tabs.test.ts:9-10` setelah tab brain dihapus.

Laporan putaran kedua di bawah ini tetap berlaku untuk temuan lainnya.

- **Tanggal:** 22 Desember 2026 (putaran kedua)
- **Commit:** `b1dc7cc` di `fase-1`, dibandingkan dengan `f2f1298` (produksi)
- **Cakupan:** PLAN bagian 40, halaman rekaman bertab dan pengaturan tab per akun (migrasi `0039`), ditambah perbaikan
  temuan putaran pertama (`078e4b9..b1dc7cc`). Putaran pertama (`078e4b9`) memberi NO-GO dengan 2 HIGH dan 6 MEDIUM
  baru; laporannya ada di `git show 078e4b9:docs/RELEASE_REPORT.md`.
- **Vonis:** **GO dengan catatan** (0 CRITICAL, 0 HIGH, 2 MEDIUM lama, 6 LOW baru)

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 339 tes |
| `npm run build` | Lulus |
| `npm run test:db` | Lulus: 154 tes. Satu putaran sebelumnya gagal karena koneksi ke Neon terputus ("Connection terminated unexpectedly"); diulang dan lulus semua |
| `npx playwright test` | Lulus: 14 tes, termasuk penolakan tamu untuk `GET /api/recordings/[id]/speakers/[speaker]` |
| `npm audit --omit=dev` | 0 critical, 0 high, 14 moderate (sama seperti sebelumnya) |
| `git ls-files` rahasia | Bersih (hanya `.env.example`) |

Uji browser di server lokal dengan akun pemilik, tanpa menulis data:
- tab Pembicara memuat ucapan saat dibuka; jumlahnya sama dengan sebelumnya, dan HTML halaman tidak lagi memuatnya;
- halaman tidak menggulir sendiri saat dibuka, juga di lebar HP;
- di HP navbar bergeser ke samping saat tab diganti, tanpa menggulir halaman;
- cap waktu di Poin Kunci membuka Transkrip, dan fokus pindah ke segmen tujuan yang terlihat;
- berpindah versi summary (Main Brain ↔ Collective Brain) tetap menampilkan tab terpilih dan isinya;
- peringatan React "kunci ganda" di tab Pembicara ditemukan saat uji dan sudah diperbaiki.

**Belum diuji:** menyalakan atau mematikan tab lewat browser (mengubah data akun pemilik; penyimpanannya lulus di tes
database).

## Tahap 2 — Review perbaikan (`078e4b9..b1dc7cc`)

| Agent | Vonis |
|---|---|
| code-reviewer | HIGH 1–2 dan MEDIUM 1–6 diperbaiki; 1 LOW |
| security-reviewer | AMAN |
| performance-optimizer | Duplikasi transkrip hilang; 2 LOW |
| typescript-reviewer | 2 LOW |
| react-reviewer | HIGH dan MEDIUM diperbaiki; 4 LOW |
| database-reviewer | 1 LOW |

## Temuan

### MEDIUM (lama, dari laporan 21 Desember 2026, belum dikerjakan)

1. Satu rekaman dari browser yang dimodifikasi masih bisa melewati batas 5 jam audio.
2. Transkrip 3 jam dirender utuh, satu komponen klien per segmen.

### LOW baru (temuan yang sama digabung)

1. **Tab terpilih bisa di luar navbar saat halaman dibuka di HP** — `recording-tabs.tsx:81`. Penjaga `mounted` melewati
   geseran pertama, padahal kini hanya navbar yang digeser. Saran: hapus penjaga itu.
2. **Tab berpindah sendiri saat data dimuat ulang** bila pengguna belum memilih tab, misalnya dari Pembicara ke Poin
   Kunci ketika summary selesai dibuat — `recording-tabs.tsx:43`.
3. **Muat ulang ucapan yang gagal menghapus daftar yang sudah tampil** — `speaker-panel.tsx:349`. Saran: pertahankan
   daftar lama bila muat ulang gagal.
4. **Fokus keyboard hilang setelah "Coba lagi"** di tab Pembicara — `speaker-panel.tsx:370`.
5. **Satu permintaan per label pembicara gabungan** setiap kali tab dibuka. Tidak mengenai batas 50 permintaan keluar
   karena tiap permintaan dipanggil terpisah.
6. **`listSpeakerLines` belum punya tes database** (pemilik, anggota brain, orang luar). Akses tabelnya sudah teruji di
   `tests/db/collective.test.ts`.

### LOW dari putaran pertama yang masih ada

- Cabang `collapsible` di `transcript-section.tsx` tidak dipakai lagi.
- Link pilihan versi membuang `?bagian=`.
- Semua sakelar di Pengaturan dinonaktifkan saat satu sedang disimpan.
- Balasan sukses yang tidak bisa dibaca dianggap tersimpan — `recording-tab-settings.tsx:40`.
- Daftar Konsep sebagai komponen server menambah ~0,4–0,8 MB data halaman untuk ~415 konsep.
- Pencarian hubungan per konsep O(konsep × hubungan) di server — `concept-list.tsx:96`.
- Sesama anggota Collective Brain bisa membaca kolom `recording_tabs` di tingkat database (hanya pilihan tampilan).
- Zona Berbahaya bisa menjadi tab yang terbuka otomatis pada rekaman yang belum punya transkrip.

Temuan LOW yang lebih lama tetap tercatat di `git show f2f1298:docs/RELEASE_REPORT.md`.

## Langkah berikutnya

1. Dengan izin pemilik, merge `fase-1` ke `main` (deploy otomatis), lalu cek kesehatan produksi.
2. Uji di produksi: tab Pembicara pada rekaman panjang, dan sakelar tab di Pengaturan.
3. Sesudahnya: LOW 1–4 kecil dan bisa dikerjakan sekaligus; MEDIUM 2 (transkrip dimuat bertahap) tetap yang terbesar.
