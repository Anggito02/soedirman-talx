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
2. **Release-gate baru (27 November): GO dengan catatan**, laporannya di `docs/RELEASE_REPORT.md`. Tidak ada
   CRITICAL/HIGH. Ada 4 MEDIUM yang menunggu keputusan Anda; belum ada yang saya perbaiki.
   - Saran saya, perbaiki sebelum merge:
     - jeda untuk "Susun ulang summary", supaya jatah AI tidak bisa dihabiskan lewat bolak-balik centang Main Brain;
     - validasi Zod di sakelar "Buat summary otomatis".
   - **Merge ke `main` menunggu izin Anda.** Sampai deploy, jangan membuat rekaman lewat server lokal di laptop. Kode
     baru bisa membuat rekaman "Transkrip siap" yang belum dikenali kode produksi.
3. **Release-gate bagian 35 (mind map dan peta konsep bisa disunting): NO-GO.** Laporannya di
   `docs/RELEASE_REPORT.md`.
   - **1 HIGH:** "Selesai menyunting" bisa menutup editor sebelum perubahan terakhir tersimpan, mis. saat simpan
     otomatis masih berjalan atau jaringan putus. Akibatnya suntingan terakhir hilang.
   - **8 MEDIUM.** Yang terpenting:
     - simpan otomatis mengulang tanpa batas setelah galat;
     - suntingan versi tim masih terbaca setelah rekaman dikeluarkan dari Collective Brain;
     - Ctrl+Z di kolom teks mengurungkan per huruf.
   - Saran saya: izinkan saya memperbaiki HIGH dan MEDIUM 1–5, lalu jalankan release-gate ulang. Sampai diperbaiki,
     bagian 35 jangan di-merge.
   - Bagian 34/29/30/F5.4 sudah GO dengan catatan, jadi bisa di-merge lebih dulu dengan izin Anda (sampai commit
     `c296be9`).
4. **Temuan LOW release-gate lama:** 15 temuan (7 dari bagian 28/31/32, 8 dari bagian 33). Rinciannya ada di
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

### Bagian 30: rekaman lepas dari Main Brain

Sudah di `fase-1`. Migrasi `0030` sudah dijalankan; kode lama di produksi tidak memakainya.

- **Rekam/Upload:** kotak Main Brain kini bisa dilepas.
  - Lepas, lalu rekam sebentar dan klik "Buat summary".
  - Summary-nya harus netral: tidak memakai preferensi summary (tingkat detail, fokus) dari Main Brain.
  - Rekaman tetap muncul di Beranda, tetapi tidak muncul di halaman Main Brain.
- **Halaman rekaman yang sudah punya summary:** lepas centang Main Brain di bagian Brain.
  - Harus muncul kotak kuning "Konteks summary sudah berubah" dengan tombol "Susun ulang summary".
  - Klik tombolnya: summary disusun ulang. Ini satu panggilan AI untuk summary, dan satu lagi untuk bagian khusus bila
    jenis sesinya punya.
  - Centang lagi Main Brain: kotak kuningnya muncul lagi, karena summary sekarang netral.
- **Halaman Main Brain:** setelah rekaman dilepas, ringkasan Main Brain tetap ada tetapi ditandai perlu disusun ulang.
- **Koreksi transkrip** pada rekaman di luar Main Brain tetap menambah kamus Main Brain.

### Fase 5 bagian 4: membaca tanpa internet

Ini hanya bisa diuji setelah deploy ke produksi, atau lewat server lokal di laptop.
- Saat online, buka Beranda dan 2–3 rekaman (lewat klik biasa). Tunggu beberapa detik di tiap halaman.
- Nyalakan **mode pesawat**, lalu tutup dan buka lagi aplikasinya (atau muat ulang halaman).
  - Beranda dan rekaman yang tadi dibuka harus tetap tampil, lengkap dengan summary dan transkrip ("Tampilkan
    transkrip lengkap").
  - Di atas halaman ada bilah kuning "Kamu sedang offline…".
  - Rekaman yang belum pernah dibuka menampilkan halaman "Kamu sedang offline" dengan tautan ke Beranda.
- Matikan mode pesawat: bilahnya hilang dan semuanya normal lagi.
- **Privasi:** klik Keluar, lalu nyalakan mode pesawat dan buka aplikasi. Tidak boleh ada summary yang tampil.
- Coba di Android (Chrome) dan iPhone (Safari dan aplikasi yang dipasang).

### Bagian 35: mind map yang bisa disunting (potongan 1–2)

Sudah di `fase-1`. Migrasi `0031` (tabel baru) sudah dijalankan.

- **Perlu Anda putuskan:** mind map memakai editor **daftar bertingkat** di HP dan laptop. Di laptop, simpul bisa
  diseret ke simpul lain. Kanvas posisi bebas saya kerjakan untuk peta konsep saja. Apakah ini cukup, atau mind map
  juga perlu kanvas?
- **Uji:** buka rekaman, Peta pengetahuan → Mind map → **Sunting**.
  - Ubah teks, tambah ranting, beri warna dan penanda "Penting", isi catatan dan menit (mis. 1:30), lalu pindahkan
    satu ranting ke cabang lain.
  - Tunggu tulisan "Tersimpan", lalu klik **Selesai menyunting**. Mind map harus menampilkan suntingan dan keterangan
    "Disunting …".
  - Buka lagi, klik **Riwayat** → **Pulihkan**, lalu coba **Kembalikan ke versi AI** dan **Urungkan**.
  - Buka di dua perangkat sekaligus. Perangkat kedua harus melihat "Sedang disunting …" dan tidak bisa menyimpan.
  - Biarkan editor terbuka 2 menit tanpa disentuh: editor menutup sendiri dan kuncinya lepas.
- Di Collective Brain (versi tim): editor bisa menyunting, viewer hanya membaca, dan pemilik brain bisa "Ambil alih".
- **Peta konsep (potongan 3):** Peta pengetahuan → Peta konsep → **Sunting**.
  - Di laptop terbuka mode **Kanvas**: geser beberapa konsep, klik satu konsep lalu ganti nama dan definisinya.
  - Pindah ke mode **Daftar**: tambah awan baru, pindahkan konsep ke awan itu, tambah hubungan dan beri label, lalu
    klik ⇄ untuk membalik arah panah.
  - Klik **Selesai menyunting**: peta harus menampilkan posisi dan isi baru, dengan keterangan "Disunting …".
  - Di HP hanya mode Daftar yang tersedia.
- **Link berbagi (potongan 4):**
  - buat link sebelum menyunting, lalu sunting mind map. Buka link-nya: suntingan terbaru harus tampil, dengan "Disunting
    manusia, …";
  - buat link dengan "Samarkan nama pembicara". Nama pembicara di suntingan harus berganti "Pembicara N".
- **Unduh:** di mind map dan peta konsep ada tombol **PNG** dan **PDF**.
  - PNG mengunduh gambar seluruh peta.
  - PDF membuka dialog cetak; pilih "Simpan sebagai PDF". Coba juga di HP.
- **Versi AI baru (potongan 5):**
  - sunting mind map rekaman yang lama, lalu klik "Perbarui mind map" atau "Susun ulang summary" (memakai jatah AI);
  - di atas mind map harus muncul "Ada versi AI baru" dengan pilihan Suntingan / Versi AI / Bandingkan, dan tombol
    "Ganti dengan versi AI";
  - tanda ini juga muncul setelah Anda memberi nama pembicara, karena teks AI ikut berubah.
- **Peta brain:** setelah menyunting peta konsep beberapa rekaman, klik "Susun ringkasan brain". Peta brain harus
  memakai konsep hasil suntingan Anda.

## Catatan umum

- Pengaturan "lanjut otomatis setelah limit" tidak tersedia di aplikasi Claude. Yang saya nyalakan adalah "tetap
  menyala" (keep awake) selama sesi bekerja. Bila limit habis, sesi berhenti sampai Anda mengirim pesan lagi.
