# Uji teknis 3 — Unggah file besar dan pemotongannya

Tanggal: 14 November 2026. Bagian dari Fase 0 (`docs/PLAN.md` bagian 14, dan bagian 7a).

## Keputusan

Pemotongan file unggahan dikerjakan **di browser**, tidak di server (Cloudflare Containers):

- File sampai 25 MB dikirim utuh sebagai satu potongan; Whisper membaca formatnya sendiri.
- File di atas 25 MB dibuka di browser, diubah menjadi mono 16 kHz, lalu dipotong per 5 menit dengan
  tumpang-tindih 2 detik (sama dengan rekam langsung) dan dikirim sebagai WAV.
- Karena seluruh audio dibuka di memori, jalur ini dibatasi sampai 2 jam per file. File yang lebih panjang
  diminta dipotong dulu oleh pengguna. Batas umum tetap 500 MB dan 4 jam per rekaman.
- Containers tidak dipakai sekarang karena butuh paket berbayar; ditinjau lagi bila batas 2 jam terasa
  menyulitkan atau HP sering gagal membuka file besar.

Unggahan dikirim lewat Worker ke R2 (binding), tidak lewat tautan R2 bertanda tangan, karena tautan bertanda
tangan butuh kunci API R2 tersendiri. Batas permintaan Workers 100 MB tidak terlampaui karena tiap potongan
paling besar 25 MB.

## Yang sudah diuji (laptop, browser bawaan aplikasi)

| Uji | Hasil |
|---|---|
| WAV 3,2 MB (100 detik), jalur kirim utuh | Diproses sampai summary dalam sekitar 75 detik |
| WAV 30 MB (16 menit 11 detik), jalur potong di browser | Dipotong menjadi 4 bagian, diunggah, dan diproses sampai summary dalam sekitar 3,5 menit |
| Sambungan antarpotongan pada file 16 menit | Tidak ada kalimat ganda di 3 titik sambungan |
| File bukan audio (PDF berekstensi apa pun) | Ditolak server dengan pesan yang jelas (415) |
| Potongan yang sama diunggah dua kali | Ditimpa, tidak menjadi duplikat |
| "Selesai unggah" dikirim dua kali | Hanya satu alur pemrosesan yang berjalan |

## Yang belum diuji

- Unggah di HP Android dan iPhone, terutama file besar (memori HP lebih kecil).
- File M4A, MP3, AMR, dan video asli dari HP atau WhatsApp. Pengujian di atas memakai WAV buatan.
- Unggahan yang terputus di tengah lalu dilanjutkan pada koneksi lambat.
- Rekaman 3 jam penuh.
