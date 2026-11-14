# Uji teknis 4 — Perbandingan model summary Workers AI

Tanggal: 14 November 2026. Bagian dari Fase 0 (`docs/PLAN.md` bagian 14).

## Kesimpulan

Tidak ada model yang lulus rubrik "sesuai sumber" tanpa cacat pada percobaan ini.

- **`gemma-sea-lion-v4-27b-it`** paling setia pada transkrip dan bahasanya paling alami, tetapi kurang lengkap.
- **`gpt-oss-120b`** paling lengkap, tetapi mengarang satu hal (nama bulan), memakai kata Inggris, dan paling lambat.
- **`gpt-oss-20b`** dan **`qwen3-30b`** salah menyebut penanggung jawab tugas, jadi tidak layak untuk summary akhir.

Saran untuk Fase 1: mulai dengan `gemma-sea-lion-v4-27b-it` sebagai model summary akhir, dan pertahankan
`gpt-oss-120b` sebagai pembanding. Tahap pemeriksaan mutu (tahap 7 di rencana) wajib ada sejak awal, karena
kesalahan seperti bulan yang dikarang dan penanggung jawab yang tertukar tidak tertangkap oleh pemeriksaan otomatis sederhana.

Keputusan ini belum final. Batasan uji di bawah cukup besar.

## Cara uji

- **Transkrip:** `evals/transkrip-musyawarah.txt`, rapat dusun buatan sepanjang 562 kata dengan cap waktu, lima
  pembicara, dan beberapa kata Jawa. Bersih, tanpa salah dengar.
- **Acuan:** 12 fakta di `evals/fakta-musyawarah.json`.
- **Instruksi:** sama untuk semua model (ada di `evals/uji-summary.mjs`): tiga bagian (inti, poin kunci, tindak
  lanjut), bahasa sehari-hari, hanya isi transkrip, cap waktu di tiap butir, kata daerah dijelaskan.
- **Jalannya:** satu kali per model lewat binding Workers AI. Skor otomatis menghitung fakta yang tercakup (lewat
  kata kunci) dan angka yang tidak ada di transkrip; sisanya dinilai dengan membaca hasilnya.

## Hasil

| Model | Fakta tercakup | Kesalahan isi | Waktu | Neuron | Kata |
|---|---|---|---|---|---|
| `gpt-oss-120b` | 12 dari 12 | 1 (bulan dikarang) | 46 detik | 193 | 319 |
| `gpt-oss-20b` | 11 dari 12 | 2 (penanggung jawab salah, kalimat rancu) | 6 detik | 47 | 264 |
| `gemma-sea-lion-v4-27b-it` | 10 dari 12 | 0 | 9 detik | 66 | 223 |
| `qwen3-30b-a3b-fp8` | 9 dari 12 | 2 (penanggung jawab salah, pertanyaan terbuka yang keliru) | 8 detik | 39 | 213 |

Hasil lengkap tiap model ada di `evals/hasil/`.

### Catatan per model

**`gpt-oss-120b`**
- Semua fakta tercakup, termasuk rincian anggaran dan pertanyaan yang belum terjawab.
- Menulis "9 April" dua kali. Transkrip hanya menyebut "tanggal 9"; bulannya dikarang.
- Memakai "steamroller", "full", dan tanda "≈", padahal diminta bahasa sehari-hari.
- 46 detik untuk transkrip pendek. Sebagian besar token keluaran dipakai untuk penalaran internal.

**`gpt-oss-20b`**
- Menulis bahwa Pak Kadus menyiapkan usulan ke kabupaten. Di transkrip itu tugas Pak Carik.
- "Penjadwalan mulai 9 Minggu" tidak bisa dipahami.
- Bagian inti tidak diberi cap waktu, dan satu cap waktu salah.

**`gemma-sea-lion-v4-27b-it`**
- Tidak ditemukan isi yang dikarang atau tertukar.
- Satu-satunya model yang menjelaskan "sirtu" dan "stoomwals", sesuai instruksi.
- Tidak menyebut besar potongan harga (Rp100 per kilo) dan rincian anggaran (65 juta, sisa 30 juta).
- Poin kunci ditulis sebagai paragraf, tidak sebagai butir. Satu cap waktu kurang tepat.

**`qwen3-30b-a3b-fp8`**
- Menulis bahwa Pak Carik mengecek alat berat. Di transkrip itu tugas Pak Kades.
- Menyebut "detail biaya urug sirtu" sebagai belum terjawab, padahal sudah dijawab (20 juta).
- Tidak menyebut Musrenbang, dan beberapa cap waktu meleset.

## Biaya

Satu ringkasan memakai 39 sampai 193 Neuron untuk transkrip ini. Dengan harga $0,011 per 1.000 Neuron, yang
termahal sekitar $0,002 (sekitar Rp35). Jatah gratis 10.000 Neuron per hari cukup untuk puluhan ringkasan
seukuran ini, tetapi transkrip sungguhan jauh lebih panjang.

## Batasan uji

- Satu transkrip buatan dan pendek. Rekaman sungguhan 1 sampai 3 jam belum diuji.
- Transkripnya bersih. Hasil transkripsi otomatis akan berisi salah dengar.
- Satu kali jalan per model, jadi variasi antar-percobaan tidak terukur.
- Penilaian "kesalahan isi" dan "bahasa alami" dilakukan dengan membaca oleh satu penilai, bukan oleh tim.
- Skor otomatis memakai kata kunci dan tidak menangkap bulan yang dikarang maupun penanggung jawab yang tertukar.
- Bahasa daerah hanya muncul sebagai beberapa kata Jawa.

## Yang perlu dilakukan berikutnya

1. Ulangi dengan transkrip sungguhan dari tim begitu ada rekaman, dan minta tim menilai hasilnya.
2. Perbaiki instruksi untuk kelengkapan angka pada `gemma-sea-lion`, lalu uji ulang.
3. Bangun tahap pemeriksaan mutu yang memeriksa nama penanggung jawab dan tanggal terhadap transkrip.

## Cara mengulang

Skrip `evals/uji-summary.mjs` membutuhkan rute sementara yang meneruskan panggilan ke binding Workers AI
(`POST /api/tmp-uji-summary` dengan `model`, `system`, `prompt`). Rute itu sengaja tidak di-commit; di Fase 1
skrip ini akan memakai lapisan `src/lib/ai/` langsung.
