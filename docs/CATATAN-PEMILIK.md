# Catatan untuk pemilik: keputusan dan uji manual

Ditulis selama kerja mandiri mulai 27 November 2026. Isinya hal yang perlu Anda putuskan atau coba sendiri.

Semua pekerjaan ada di branch `fase-1` dan **belum di-merge ke `main`**, jadi belum ada di produksi. Merge menunggu izin
Anda, setelah release-gate.

## Perlu diputuskan

1. **Palet mode gelap (bagian 34).**
   - Buka `docs/pratinjau/palet-gelap.html` di browser (klik dua kali berkasnya).
   - Pilih A "Batu nila", B "Malam lembut", atau C "Nila redup". Tombol "Bandingkan berdampingan" menampilkan
     keempatnya sekaligus.
   - Setelah dipilih, nilainya saya pasang ke aplikasi.
2. **Temuan LOW release-gate lama:** 15 temuan (7 dari bagian 28/31/32, 8 dari bagian 33). Rinciannya ada di
   `docs/RELEASE_REPORT.md` versi sebelumnya (git: commit `2727349`).

## Uji manual

### Bagian 34: warna mode gelap

Sudah di `fase-1`, belum di produksi. Uji di server lokal.

- Di mode gelap (Pengaturan → Tema → Gelap), buka rekaman yang punya beberapa pembicara.
  - Warna nama pembicara harus terbaca, termasuk Pembicara 1. Sebelumnya warnanya biru tua di atas latar gelap.
- Di halaman Rekam, mulai rekam. Tombol merah "Berhenti" harus terbaca jelas di mode gelap.
- Peta konsep di mode gelap: garis tepi awan berwarna terang, bukan gelap.
- Tombol bulat putar audio: sentuh atau arahkan kursor di mode gelap. Ikon putihnya harus tetap terlihat; dulu latarnya
  berubah hampir putih.

### Bagian 29: summary lewat tombol

Sudah di `fase-1`. Migrasi `0029` sudah dijalankan di database bersama; isinya hanya menambah, jadi produksi tidak
terganggu.

- **Penting setelah deploy:** pengaturan "Buat summary otomatis" bawaannya **mati**. Rekaman baru berhenti di
  "Transkrip siap" sampai Anda mengklik "Buat summary". Bila ingin seperti dulu, nyalakan di Pengaturan → Summary.
- Rekam atau upload rekaman pendek (±1 menit) dengan pengaturan mati.
  - Status harus berhenti di "Transkrip siap" (lencana kuning). Tidak boleh ada tanda "macet".
  - Di halaman rekaman ada panel "Transkrip siap, summary belum dibuat", lengkap dengan pilihan jenis sesi.
  - Beri nama pembicara dan koreksi satu kalimat transkrip, lalu ganti jenis sesi dan klik "Buat summary".
  - Summary harus memakai nama pembicara dan jenis sesi yang baru.
- Di Beranda, kartu rekaman "Transkrip siap" punya tombol kecil "Buat summary".
- Nyalakan "Buat summary otomatis", lalu rekam lagi. Summary harus langsung disusun seperti dulu.
- Rekaman lama tidak berubah. "Proses ulang" pada rekaman lama yang gagal tetap lanjut sampai summary.

## Catatan umum

- Pengaturan "lanjut otomatis setelah limit" tidak tersedia di aplikasi Claude. Yang saya nyalakan adalah "tetap
  menyala" (keep awake) selama sesi bekerja. Bila limit habis, sesi berhenti sampai Anda mengirim pesan lagi.
