# Release Report: Fase 5 bagian 1–3 (pasang di HP, layar kecil, perekaman andal)

- **Tanggal:** 24 November 2026
- **Commit yang diperiksa:** `ff023db` di branch `fase-1`, ditambah perbaikan sesudah gate. Perubahan dibandingkan
  `main` (`58727ef`): 6 commit, 33 berkas, +855 / −333 baris.
- **Vonis: GO dengan catatan**, setelah perbaikan. Awalnya ada 1 HIGH (perekam), dan sudah diperbaiki serta diuji
  ulang sebelum merge. MEDIUM yang ditemukan juga sudah diperbaiki. Sisanya LOW.

Cakupan:
- Manifest PWA, ikon, dan "Aplikasi di HP" di Pengaturan.
- Target ketuk 44 px dan audit layar kecil.
- Penanganan gangguan saat merekam.
- Perapian LOW sebelumnya: teks panel anggota, batas set uji, nama model REST.
- Catatan kebijakan Gemini dan keputusannya (tingkat gratis selama testing).

## Tahap 1: kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 132 tes |
| `npm run build` | Lulus (ikon dan CSS `tap` ada di hasil build) |
| `npm run test:db` (hak akses di Neon) | Lulus: 11 berkas, 93 tes |
| `npx playwright test` | Lulus: 10 tes |
| `npm audit --omit=dev` | Tetap 13 moderate, tidak ada high/critical |
| File rahasia di git | Tidak ada (hanya `.env.example`) |
| Uji di browser | Manifest dan ikon tersaji; tombol pasang (event tiruan); audit 360/375 px; perekam dengan mikrofon dan server tiruan (`mute`, `unmute`, `ended`, perekam berhenti sendiri) |

## Tahap 2: review

| Reviewer | Vonis |
|---|---|
| code-reviewer | Ada temuan (1 HIGH, 1 LOW) |
| security-reviewer | Aman (1 LOW) |
| performance-optimizer | Aman (1 LOW) |
| typescript-reviewer | Ada temuan (1 MEDIUM, 5 LOW) |
| react-reviewer | Aman (1 MEDIUM, 2 LOW) |
| database-reviewer | Aman (tidak ada perubahan database) |

### HIGH (sudah diperbaiki)

1. **Perekam yang berhenti sendiri bisa menandai rekaman selesai tanpa potongan terakhir.**
   `src/components/recordings/recorder.tsx`.
   - Penyebab: entri perekam dihapus dari daftar aktif sebelum potongan terakhir tersimpan dan masuk antrean unggah,
     sehingga `stop()` tidak menunggunya.
   - Akibat: `finishRecording` bisa jalan lebih dulu, padahal ini justru kasus yang ingin diselamatkan (browser
     menghentikan perekam di latar belakang). Celah serupa ada di mode potongan.
   - Perbaikan: di kedua mode, entri dilepas dan gangguan diproses hanya setelah potongan tersimpan dan antre.
   - Diuji ulang dengan mematikan mikrofon langsung (`track.stop()`), sehingga perekam berhenti sendiri. Urutannya:
     unggah potongan, lalu `finish`, lalu pindah ke `?terhenti=1`.

### MEDIUM (sudah diperbaiki)

- **Tombol "Pasang aplikasi" bisa macet nonaktif** bila `prompt()` gagal. Sekarang memakai `try/finally` di
  `promptInstall` dan di tombolnya.
- **Ref fungsi gangguan ditulis saat render.** Sekarang lewat `useEffect`. Pesan jeda memakai terjemahan terbaru
  (`tRef`).

### LOW

Sudah diperbaiki:
- **Wake Lock:** dilepas bila halaman ditinggalkan saat permintaannya masih berjalan.
- **Catatan jeda:** wadah pengumumannya (`role="status"`) selalu ada.
- **Set uji:** hitungan 429 direset oleh galat lain, dan `--maks-neuron` divalidasi.
- **Regex nama model REST:** menolak segmen `.` dan `..`.

Belum, dicatat:
- **Area ketuk `tap` bisa tumpang tindih** pada cap waktu yang sangat berdekatan. Perlu dilihat saat uji di HP.
- **Catatan jeda tidak hilang** sampai perekaman selesai.
- **Mode potongan** (Jawa/Sunda) tidak mengenali perekam yang berhenti tanpa event `ended` atau `onerror`.
- **Di luar cakupan:** pesan galat unggah di `src/lib/recordings/client.ts` ("Koneksi terputus.", "Upload gagal (…)")
  belum lewat kamus terjemahan.

### Terverifikasi aman

- Tidak ada perubahan database, rute API, RLS, atau kueri. `finish` dengan potongan yang tidak lengkap aman: transkrip
  menjadi parsial, data tidak rusak, dan sisanya bisa diunggah dari perangkat.
- Manifest dan ikon publik, tanpa data pengguna. Middleware tidak membuka halaman terlindungi. `?terhenti=1` hanya
  memunculkan teks statis untuk pemilik.
- `tap` hanya aktif di layar sentuh, dan tampilan desktop tidak berubah. Ikon kecil (1,6–11 KB). Listener dibersihkan,
  dan pembersihan saat halaman ditinggalkan tidak dianggap gangguan.

## Sesudah perbaikan

- `npm run check` (132 tes) dan Playwright (10 tes) lulus. Build dan `test:db` (93 tes) lulus pada putaran yang sama
  dengan perbaikan perekam.
- Satu tes kamus sempat gagal karena pesan jeda dipanggil lewat variabel bernama `tr`, sehingga kuncinya tidak
  terkumpul. Variabel itu dinamai `t`, dan tesnya lulus.

## Langkah berikutnya

1. Merge `fase-1` ke `main` (diminta pemilik proyek, untuk uji di HP).
2. Pemilik proyek menjalankan daftar uji di HP (PLAN bagian 25) dan mencatat hasilnya di bagian 21.
3. Fase 5 bagian 4 (membaca tanpa internet).
