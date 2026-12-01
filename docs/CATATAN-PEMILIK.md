# Catatan untuk pemilik: keputusan dan uji manual

Ditulis selama kerja mandiri mulai 27 November 2026. Isinya hal yang perlu Anda putuskan atau coba sendiri.

**28 November 2026: semua pekerjaan di bawah sudah di-merge ke `main` atas izin Anda dan live di produksi** (commit
`7f9d15e`). Migrasi `0034` menghapus bawaan `now()`, jadi rekaman baru berhenti di "Transkrip siap" bila "Buat summary
otomatis" mati. Uji manual di bawah kini bisa dilakukan langsung di produksi. Tulisan "belum di produksi" di bawah
ditulis sebelum merge.

## Perlu diputuskan

1. **Palet mode gelap (bagian 34): sudah dipasang palet A "Batu nila".** Uji di server lokal dalam mode gelap
   (Pengaturan → Tampilan → Gelap):
   - Beranda, halaman rekaman, halaman brain, Pengaturan, modal Bagikan, dan Kelola Link;
   - kartu harus jelas terpisah dari latar, dan modal/menu sedikit lebih terang dari kartu;
   - peta konsep, mind map, dan editornya;
   - coba juga "ikuti perangkat" dengan HP dalam mode gelap.
2. **Release-gate baru (27 November): GO dengan catatan**, laporannya di `docs/RELEASE_REPORT.md`. Tidak ada
   CRITICAL/HIGH. Ada 4 MEDIUM yang menunggu keputusan Anda; belum ada yang saya perbaiki.
   - Saran saya, perbaiki sebelum merge:
     - jeda untuk "Susun ulang summary", supaya jatah AI tidak bisa dihabiskan lewat bolak-balik centang Main Brain;
     - validasi Zod di sakelar "Buat summary otomatis".
   - Anda memilih merge tanpa memperbaikinya dulu (28 November).
   - **30 November:** Anda meminta lanjut tanpa ditanya, jadi keempatnya saya perbaiki di `fase-1` mengikuti saran
     laporan (`49852ef`), dan release-gate ringkasnya **GO**. Sudah di-merge atas izin Anda dan live di produksi
     (`427c25c`).
     - Uji: lepas centang Main Brain pada rekaman yang summary-nya baru disusun, lalu klik "Susun ulang summary".
       Harus muncul pesan "baru saja disusun… sekitar 10 menit lagi", dan tidak ada panggilan AI.
3. **Release-gate bagian 35: GO dengan catatan**, setelah HIGH dan semua MEDIUM diperbaiki atas izin Anda (laporan di
   `docs/RELEASE_REPORT.md`). Sisanya 10 LOW yang menunggu keputusan Anda.
   - Yang berubah di editor:
     - "Selesai menyunting" tidak menutup bila ada perubahan yang belum tersimpan; ada tombol "Tutup tanpa menyimpan";
     - simpan yang gagal tidak diulang terus;
     - Ctrl+Z di kolom teks memakai urungkan bawaan kolom;
     - di kanvas, konsep bisa digeser dengan Tab lalu tombol panah.
   - Uji tambahan: kosongkan teks satu simpul lalu klik Selesai menyunting. Editor harus tetap terbuka dengan pilihan
     "Tutup tanpa menyimpan".
   - Seluruh `fase-1` (bagian 34 persiapan, 29, 30, F5.4, 35) kini bisa di-merge dengan izin Anda.
4. **Temuan LOW release-gate lama:** 15 temuan (7 dari bagian 28/31/32, 8 dari bagian 33). Rinciannya ada di
   `docs/RELEASE_REPORT.md` versi sebelumnya (git: commit `2727349`).

5. **Bagian 36 (1 Desember): perbaikan LOW release-gate di `fase-1`, belum di produksi.** Anda meminta lanjut tanpa
   ditanya, jadi saya hanya mengerjakan temuan LOW yang aman dan jelas; release-gate ringkasnya **GO**. Rinciannya,
   termasuk LOW yang menunggu keputusan Anda, ada di `docs/PLAN.md` bagian 36. Sudah di-merge atas izin Anda.
   Migrasi `0035` (indeks saja) sudah dijalankan.
   - **Keputusan Anda "pakai versi AI" sudah dipasang:** peta yang dikembalikan ke versi AI tidak lagi bertanda
     "Disunting", dan "Susun ringkasan brain" kembali memakai konsep ekstraksi rekaman itu. Uji: sunting peta konsep,
     klik "Kembalikan ke versi AI", tunggu "Tersimpan", lalu Selesai. Keterangan "Disunting" harus hilang. Riwayat
     tetap berisi suntingan lama.
   - **Perlu keputusan:** 1 MEDIUM, yaitu server memercayai tanda "sama dengan versi AI" dari browser
     (`docs/RELEASE_REPORT.md`).
   - Hampir semuanya tidak terlihat di layar. Yang bisa dicoba: di HP dengan **Penghemat data** menyala, buka beberapa
     rekaman lewat klik. Setelah itu, mode pesawat hanya menampilkan rekaman yang dibuka langsung (muat ulang), bukan
     yang dibuka lewat klik. Ini memang disengaja, untuk menghemat kuota.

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
