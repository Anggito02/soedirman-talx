# Functional Specification Document — Soedirman-Talx

Dokumen ini menjelaskan **apa yang dilakukan aplikasi** dan aturan yang berlaku, menurut kode per 21 Desember 2026.
Alasan di balik tiap keputusan ada di [PLAN.md](PLAN.md); cara kerjanya di dalam kode ada di
[ARSITEKTUR.md](ARSITEKTUR.md).

## 1. Ringkasan produk

Soedirman-Talx mengubah rekaman sesi (pembelajaran, interview, rapat) menjadi:

- transkrip dengan cap waktu dan label pembicara;
- summary lima lapis dan bagian khusus menurut jenis sesi;
- mind map dan peta konsep yang bisa disunting.

Rekaman dikumpulkan dalam **brain** per topik, yang punya summary dan peta gabungannya sendiri.

Ukuran keberhasilannya: summary yang benar, lengkap, dan mudah dipahami, dengan setiap butir bisa ditelusuri ke menit
rekamannya.

**Di luar cakupan saat ini:** aplikasi HP native, summary dalam bahasa selain Indonesia, dan pembayaran.

## 2. Pengguna dan peran

```mermaid
flowchart LR
  tamu["Tamu"] --> buka["Membuka link berbagi<br/>Daftar dan masuk"]
  pengguna["Pengguna masuk"] --> rekam["Merekam dan meng-upload<br/>Mengelola rekaman sendiri<br/>Membuat brain"]
  viewer["Viewer brain tim"] --> baca["Membaca rekaman dan<br/>summary di brain itu"]
  editor["Editor brain tim"] --> sunting["Menambah rekaman miliknya<br/>Menyunting peta, kamus,<br/>dan membagikan versi brain"]
  pemilik["Pemilik brain tim"] --> kelola["Mengundang dan mengatur anggota<br/>Menghapus brain"]
  viewer -.->|"naik peran"| editor -.->|"naik peran"| pemilik
  admin["Admin"] --> kelolaadmin["Mengelola aplikasi API<br/>dan/atau pengguna"]
  superadmin["Superadmin"] --> semua["Semua bidang admin<br/>dan mengangkat admin"]
```

| Peran | Berlaku di | Yang boleh dilakukan |
|---|---|---|
| Tamu | Tanpa login | Membuka link berbagi yang masih berlaku; daftar; masuk |
| Pengguna | Akun sendiri | Semua fitur atas rekaman dan brain miliknya |
| Viewer | Satu Collective Brain | Membaca rekaman, summary, dan peta di brain itu |
| Editor | Satu Collective Brain | Hak viewer, memasukkan rekaman miliknya, menyunting peta versi tim, membagikan versi brain |
| Pemilik brain | Satu Collective Brain | Hak editor, mengundang, mengubah peran, mengeluarkan anggota, menghapus brain |
| Admin | Seluruh aplikasi, per bidang | `apps`: mengelola aplikasi API. `users`: melihat daftar dan pemakaian pengguna, menonaktifkan akun. Tidak bisa membuka isi rekaman siapa pun |
| Superadmin | Seluruh aplikasi | Semua bidang admin, ditambah mengangkat dan mencabut admin. Diisi lewat skrip di server, bukan dari aplikasi |

Peran workspace (`admin`, `member`) sudah ada di database, tetapi tidak memberi akses ke Main Brain atau Private Brain
orang lain.

## 3. Istilah

| Istilah | Arti |
|---|---|
| Rekaman | Satu sesi: audio, transkrip, dan semua hasil olahannya |
| Main Brain | Brain utama, tepat satu per pengguna, dibuat otomatis; menyimpan preferensi summary |
| Private Brain | Brain per topik, hanya terlihat pemiliknya |
| Collective Brain | Brain bersama dengan anggota dan peran |
| Summary dasar | Summary milik pemilik rekaman, disusun dengan konteks Main Brain bila rekamannya masuk ke sana |
| Versi brain | Summary rekaman yang sama, disusun ulang untuk brain lain |
| Bagian khusus | Tambahan summary menurut jenis sesi; juga bahan mind map |
| Potongan | Irisan audio 5 menit yang di-upload satu per satu |

## 4. Peta halaman

```mermaid
flowchart TD
  depan["/ (depan)"] --> masuk["/masuk"]
  depan --> daftar["/daftar"]
  masuk --> beranda["/beranda<br/>rekaman dan brain"]
  daftar --> beranda
  beranda --> rekam["/rekam"]
  beranda --> unggah["/unggah"]
  beranda --> rekaman["/rekaman/:id<br/>summary, peta, transkrip"]
  beranda --> brain["/brain/:id<br/>summary, peta, anggota, kamus"]
  beranda --> pengaturan["/pengaturan"]
  pengaturan -->|"hanya admin"| admin["/admin<br/>aplikasi API, pengguna, admin"]
  luar["Aplikasi lain"] -.->|"OAuth"| izin["/oauth/authorize<br/>persetujuan"]
  rekam --> rekaman
  unggah --> rekaman
  brain --> rekaman
  rekaman --> link["/rekaman/:id/link<br/>Kelola Link"]
  undangan["/undangan/:token"] --> brain
  bagikan["/bagikan/:token<br/>tanpa login"]
  link -.->|"membuat"| bagikan
```

## 5. Kebutuhan fungsional

Nomor FR dipakai sebagai rujukan. Kolom "Kode" menunjuk pintu masuk utamanya.

### 5.1 Akun dan pengaturan

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-01 | Pengguna mendaftar dan masuk lewat Neon Auth. Halaman selain depan, masuk, daftar, dan link berbagi butuh login | `src/lib/auth/`, `src/app/masuk` |
| FR-02 | Saat pertama masuk, profil, workspace, dan Main Brain dibuat otomatis | `src/lib/account/bootstrap.ts` |
| FR-03 | Bahasa antarmuka Indonesia atau Inggris; tersimpan di akun. Hasil AI tetap bahasa Indonesia | `src/lib/i18n/` |
| FR-04 | Mode terang atau gelap; tersimpan per perangkat | `src/lib/theme/` |
| FR-05 | "Buat summary otomatis" bisa dinyalakan; bawaannya mati dan hanya berlaku untuk rekaman baru | `src/components/app/summary-settings.tsx` |
| FR-06 | Tab halaman rekaman bisa dinyalakan atau dimatikan. Tindak Lanjut dan Uji Pemahaman mati secara bawaan; Poin Kunci dan Zona Berbahaya selalu tampil | `src/lib/prefs/tabs.ts` |

### 5.2 Merekam dan meng-upload

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-10 | Merekam dari mikrofon, dengan jeda dan lanjut ke rekaman yang sama. Masa jeda tidak dihitung | `src/lib/recordings/capture-session.ts` |
| FR-11 | Audio disimpan di perangkat lebih dulu (IndexedDB), lalu di-upload per potongan. Potongan yang gagal bisa di-upload ulang, juga setelah tab ditutup | `use-chunk-uploads.ts`, `use-leftovers.ts` |
| FR-12 | Layar dijaga tetap menyala selama merekam; pengguna diperingatkan bila perekaman terputus | `use-wake-lock.ts`, `use-recorder.ts` |
| FR-13 | Meng-upload sampai 10 file sekaligus, digabung menjadi satu rekaman atau dipisah | `src/components/recordings/uploader.tsx` |
| FR-14 | Jenis file diperiksa dari isinya, bukan dari namanya | `src/lib/recordings/limits.ts` |
| FR-15 | Pengguna memilih judul, jenis sesi, bahasa, dan brain tujuan. Main Brain tercentang sejak awal dan boleh dilepas | `session-fields.tsx` |
| FR-16 | Untuk interview, tampil pengingat bahwa narasumber harus setuju direkam | `session-fields.tsx` |

### 5.3 Transkrip

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-20 | Transkripsi berjalan otomatis setelah upload selesai | `src/lib/pipeline/stages/transcribe.ts` |
| FR-21 | Bahasa Indonesia dan deteksi otomatis memakai Deepgram dengan label pembicara; Jawa dan Sunda memakai Whisper tanpa label. Glosarium tidak dikirim ke Deepgram, karena membuat istilah glosarium muncul di tempat kata lain; ejaan baku dijaga di summary (FR-65). Bila Deepgram menolak kuncinya, rekaman upload ditranskripsi Whisper tanpa label dan halaman rekaman memberi tanda | `src/lib/pipeline/stages/context.ts`, `stages/transcribe.ts` |
| FR-22 | Pengguna mengklik cap waktu untuk mendengar bagian aslinya, atau mendengar satu pembicara saja | `player.tsx`, `speaker-panel.tsx` |
| FR-23 | Pemilik mengoreksi teks; kata yang diganti masuk kamus istilah dan membantu transkripsi Whisper berikutnya | `src/lib/glossary/` |
| FR-24 | Pemilik memberi nama pembicara; nama itu dipakai di seluruh halaman. Bila seseorang memperkenalkan diri di rekaman, kartu pembicaranya menampilkan usulan nama dan tombol "Pakai nama ini" | `src/lib/recordings/speakers.ts`, `speaker-panel.tsx` |

### 5.4 Summary

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-30 | Pemrosesan berhenti di "Transkrip siap" sampai pemilik menekan "Buat summary", kecuali summary otomatis menyala | `summary-request.ts` |
| FR-31 | Summary punya lima lapis: inti, poin kunci, rincian per topik, peta pengetahuan, dan tindak lanjut | `src/lib/pipeline/schemas.ts` |
| FR-32 | Setiap butir merujuk segmen transkrip; butir tanpa sumber yang sah dibuang | `src/lib/pipeline/postprocess.ts` |
| FR-33 | Mutu summary diperiksa AI dan ditulis ulang sekali bila ada masalah serius | `src/lib/pipeline/summarize.ts` |
| FR-34 | Bagian khusus: rapat (tugas, isu, keputusan), interview (tema, kode, kutipan), pembelajaran (uji diri, konsep, contoh) | `src/lib/pipeline/format.ts` |
| FR-35 | Ringkasan per pembicara untuk pembicara yang cukup banyak bicara, paling banyak 8 | `stages/speakers.ts` |
| FR-36 | Preferensi Main Brain (tingkat rincian, fokus, hal yang sudah dikuasai) memengaruhi summary berikutnya | `src/lib/prefs/schemas.ts` |
| FR-37 | Bila konteks Main Brain berubah, pemilik bisa menyusun ulang summary tanpa mentranskripsi ulang | `summary-request.ts` |
| FR-38 | Pengguna menilai summary (bagus atau kurang) dengan catatan | `src/lib/feedback/` |
| FR-39 | Halaman rekaman bertab. Di atas navbar: Inti, brain dan saran koneksi, lalu rekap suara. Tab: Poin Kunci, Tindak Lanjut, Uji Pemahaman, Peta Pengetahuan, Daftar Konsep, Pembicara, Transkrip, Zona Berbahaya. Penilaian summary di paling bawah. Cap waktu di tab summary membuka tab Transkrip | `src/components/recordings/recording-tabs.tsx` |

### 5.5 Mind map dan peta konsep

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-40 | Mind map disusun dari summary dan bagian khusus; peta konsep dikelompokkan per topik | `mindmap.ts`, `recording-map.ts` |
| FR-41 | Keduanya bisa disunting; perubahan tersimpan otomatis, bisa diurungkan, dan 10 versi terakhir disimpan | `src/lib/maps/` |
| FR-42 | Hanya satu orang menyunting pada satu waktu. Kunci lepas setelah 2 menit tanpa aktivitas; pemilik brain bisa mengambil alih | `src/lib/maps/edit-store.ts` |
| FR-43 | Suntingan bertahan saat summary disusun ulang; pengguna bisa kembali ke versi AI | `src/lib/maps/ai-seal.ts` |
| FR-44 | Peta bisa diunduh sebagai PNG atau PDF | `map-download.tsx` |

### 5.6 Rekap suara

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-50 | Tombol di halaman rekaman membuat rekap yang dibacakan satu narator, dari summary | `src/lib/pipeline/recap.ts` |
| FR-51 | Rekap bisa diputar dan diunduh | `recap-panel.tsx` |

### 5.7 Brain

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-60 | Membuat, mengubah, dan menghapus Private Brain dan Collective Brain | `src/lib/brains/store.ts` |
| FR-61 | Pemilik rekaman memasukkan atau mengeluarkan rekamannya. Mengeluarkan rekaman menghapus turunannya di brain itu | `recording-brains.tsx` |
| FR-62 | Rekaman di Collective Brain mendapat versi summary sendiri, tanpa konteks pribadi siapa pun | `src/lib/brains/versions.ts` |
| FR-63 | "Susun ringkasan brain" menggabungkan summary semua rekaman dan menyatukan konsep yang sama. Hasilnya memuat inti, 4–8 tema, keterkaitan antartema, perbedaan antarrekaman (angka, tanggal, atau rencana yang tidak sama, dengan kedua versinya), poin kunci, peta, dan tindak lanjut, dengan rujukan ke rekamannya. Sebelum disimpan, angka dan nama diperiksa terhadap bahan dan ditulis ulang sekali bila perlu; butir perbedaan dari draf hanya dibuang bila ditandai pemeriksa; tetap satu jatah AI. Rekap tampil di bawah Inti dalam lima tab (Poin Kunci bernomor, Ringkasan, Keterkaitan & Perbedaan, Tindak Lanjut, Peta Pengetahuan); tab kosong tidak tampil | `src/lib/pipeline/brain.ts` |
| FR-64 | Pencarian di brain mencakup transkrip, judul rekaman, dan konsep | `src/lib/search/` |
| FR-65 | Setiap brain punya kamus istilah. Istilah, ejaan lainnya, dan artinya dipakai AI untuk menulis ejaan baku di summary, ringkasan pembicara, dan summary brain; transkrip tidak diubah | `src/lib/glossary/` |
| FR-66 | Undangan lewat link yang berlaku 7 hari, dengan peran editor atau viewer, dan bisa dicabut | `src/lib/brains/invites.ts` |
| FR-67 | Setelah rekaman selesai, aplikasi menyarankan brain lain yang membahas hal serupa; saran bisa diterima atau ditolak | `src/lib/connections/` |

### 5.8 Berbagi

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-70 | Link berbagi berisi salinan summary dan peta, tanpa transkrip dan audio | `src/lib/share/snapshot.ts` |
| FR-71 | Masa berlaku 1 jam, 6 jam, 24 jam, 3, 7 (bawaan), atau 30 hari; paling banyak 20 link aktif per rekaman | `src/lib/share/durations.ts` |
| FR-72 | Link bisa dicabut dan disalin lagi di halaman Kelola Link, yang juga menampilkan jumlah dibuka | `share-links-manager.tsx` |
| FR-73 | Nama pembicara bisa disamarkan | `src/lib/share/snapshot.ts` |
| FR-74 | Penerima selalu melihat suntingan peta terbaru; isi summary tetap seperti saat link dibuat | `src/lib/share/store.ts` |

### 5.9 Pemakaian di HP

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-80 | Aplikasi bisa dipasang ke layar utama | `src/app/manifest.ts` |
| FR-81 | Halaman rekaman yang pernah dibuka bisa dibaca tanpa internet; simpanannya dihapus saat keluar akun | `public/sw.js`, `src/lib/pwa/offline.ts` |

### 5.10 Admin dan Open API

| No. | Kebutuhan | Kode |
|---|---|---|
| FR-90 | Halaman `/admin` hanya untuk admin; selain admin mendapat 404. Tautannya ada di Pengaturan. Superadmin melihat semua bagian, admin hanya bidangnya | `src/app/(app)/admin/`, `src/lib/admin/page.ts` |
| FR-91 | Admin `apps` mendaftarkan aplikasi lain: nama, alamat redirect (https), izin, dan batas rekaman per hari. Secret tampil sekali dan disimpan sebagai hash; bisa dibuat ulang dan aplikasinya bisa dinonaktifkan | `src/components/admin/client-manager.tsx`, `src/lib/admin/store.ts` |
| FR-92 | Admin `users` melihat daftar pengguna (nama, email, pemakaian hari ini, jumlah rekaman) dan menonaktifkan akun. Akun nonaktif ditolak database untuk semua data; Beranda menjelaskannya | `src/app/(app)/admin/pengguna/`, migrasi `0040` |
| FR-93 | Superadmin mengangkat admin lewat email dan mencabutnya | `src/components/admin/admin-manager.tsx` |
| FR-94 | Aplikasi lain merekam lewat mikrofon perangkatnya (buat rekaman, unggah potongan, selesaikan), lalu membaca status dan intisari rekaman yang dibuatnya lewat API v1 dengan token OAuth | `src/app/api/v1/`, `src/lib/api-v1/` |
| FR-95 | Aplikasi lain menghubungkan akun pengguna lewat OAuth 2.0 dengan PKCE: pengguna melihat nama aplikasi dan izinnya, lalu mengizinkan atau menolak. Token akses 1 jam, token refresh 30 hari dan diputar | `src/app/oauth/authorize/`, `src/app/api/oauth/` |
| FR-96 | Pengaturan → "Aplikasi terhubung" menampilkan aplikasi yang diberi izin, dan "Cabut izin" langsung mematikan semua tokennya | `src/components/app/connected-apps.tsx` |
| FR-97 | Intisari API v1 memuat data rekaman, Inti, poin kunci dengan cap waktu, dan mind map (pohon JSON; suntingan pengguna bila ada), juga untuk versi Team Brain | `src/lib/api-v1/recordings.ts` |
| FR-98 | Rekaman dari aplikasi lain masuk Main Brain pengguna dan diberi label "Direkam lewat {aplikasi}"; tiap aplikasi punya batas rekaman per hari | `src/lib/recordings/store.ts` |

## 6. Status rekaman

```mermaid
stateDiagram-v2
  [*] --> uploading: rekaman dibuat
  uploading --> queued: semua potongan ter-upload
  queued --> transcribing: giliran tiba
  transcribing --> transcribed: transkrip siap, summary belum diminta
  transcribing --> summarizing: summary sudah diminta
  transcribed --> queued: tombol Buat summary
  queued --> summarizing: transkrip sudah ada
  summarizing --> done: selesai
  done --> queued: Susun ulang summary
  queued --> failed: galat atau batas harian
  transcribing --> failed: galat
  summarizing --> failed: galat
  failed --> queued: Proses ulang
```

| Status | Tampil sebagai | Yang bisa dilakukan |
|---|---|---|
| `uploading` | Belum selesai di-upload | Menyelesaikan upload |
| `queued` | Menunggu giliran | Menunggu |
| `transcribing` | Mentranskripsi | Menunggu |
| `transcribed` | Transkrip siap | Mengoreksi transkrip, lalu "Buat summary" |
| `summarizing` | Menyusun ringkasan | Menunggu |
| `done` | Selesai | Semua fitur |
| `failed` | Gagal, dengan alasannya | "Proses ulang", yang melanjutkan dari tahap terakhir |

Rekaman yang diproses tetapi tidak berubah selama 45 menit dianggap macet dan juga bisa diproses ulang.

## 7. Batas

| Hal | Batas | Sumber |
|---|---|---|
| Lama satu rekaman | 4 jam | `src/lib/recordings/limits.ts` |
| File upload | 10 file; masing-masing 500 MB dan 4 jam | idem |
| File di atas 25 MB | Dipotong di browser; paling lama 2 jam | idem |
| Total berkas satu rekaman | 500 MB | `finishUpload` |
| Rekaman baru | 10 per pengguna per hari | `src/lib/quota/limits.ts` |
| Audio yang ditranskripsi | 5 jam per pengguna per hari | idem |
| Permintaan AI tambahan | 20 per pengguna per hari | idem |
| Transkripsi | Satu rekaman sekaligus per pengguna | `takeTranscriptionTurn` |

Hari dihitung menurut waktu Jakarta. Rekaman yang ditolak karena batas audio tetap tersimpan dan bisa diproses ulang
besok. Karena rekaman yang sudah mulai selalu diselesaikan, total audio sehari bisa sedikit di atas 5 jam.

**Permintaan AI tambahan** adalah susun ulang summary, rekap suara, proses ulang, bagian khusus, saran koneksi, summary
brain, dan versi brain. "Buat summary" pertama sebuah rekaman tidak dihitung.

## 8. Aturan hak akses

Dijaga oleh Row Level Security di database, bukan hanya oleh tampilan. Rinciannya di [DATABASE.md](DATABASE.md).

1. Rekaman, transkrip, dan ekstraksi hanya terlihat oleh pemiliknya dan anggota Collective Brain yang memuatnya.
2. Main Brain dan Private Brain hanya terlihat oleh pemiliknya.
3. Collective Brain terlihat oleh anggotanya, sesuai peran.
4. Hanya pemilik rekaman yang boleh memasukkan rekamannya ke sebuah brain.
5. Mengeluarkan rekaman dari Collective Brain menghapus turunannya di brain itu.
6. Saran koneksi hanya dihitung dari data yang boleh diakses penggunanya.
7. Summary Collective Brain tidak pernah memakai Main Brain perorangan.
8. Audio hanya diputar lewat rute aplikasi yang memeriksa hak aksesnya.
9. Link berbagi hanya memuat salinan summary dan peta.
10. Admin hanya melihat nama, email, dan angka pemakaian pengguna, tidak pernah isi rekaman.
11. Akun yang dinonaktifkan admin tidak bisa membaca atau menulis data apa pun.
12. Aplikasi lain hanya memegang token yang dibuat atas izin pengguna; mencabut izin, menonaktifkan aplikasi, atau
    menonaktifkan akun langsung mematikan tokennya.

## 9. Kebutuhan nonfungsional

| Bidang | Ketentuan |
|---|---|
| Keamanan | Kunci API hanya di server; header keamanan di semua balasan; transkrip diperlakukan sebagai data tidak tepercaya |
| Privasi | Panggilan Deepgram keluar dari program pelatihan model. Kuota gratis Gemini memakai isinya untuk meningkatkan produk Google, jadi rekap suara belum cocok untuk rekaman sensitif |
| Keandalan | Setiap tahap pemrosesan aman diulang dan hasilnya disimpan per tahap |
| Biaya | Paket gratis Cloudflare, Workers AI, dan Gemini; DeepSeek berbayar per pemakaian |
| Tampilan | Nyaman di lebar 360 px; target ketuk 44 px; kontras WCAG AA di kedua mode |
| Mutu AI | Perubahan instruksi AI diuji dengan `npm run eval` |

## 10. Alur utama pengguna

```mermaid
flowchart TD
  mulai(["Mulai"]) --> pilih{"Sudah punya file?"}
  pilih -->|"Belum"| rekam["Rekam dari mikrofon"]
  pilih -->|"Sudah"| unggah["Upload file"]
  rekam --> transkrip["Transkrip dibuat otomatis"]
  unggah --> transkrip
  transkrip --> auto{"Summary otomatis menyala?"}
  auto -->|"Tidak"| siap["Transkrip siap:<br/>koreksi teks dan nama pembicara"]
  siap --> tombol["Tekan Buat summary"]
  auto -->|"Ya"| summary["Summary, bagian khusus,<br/>dan peta disusun"]
  tombol --> summary
  summary --> pakai["Baca, dengar sumbernya,<br/>sunting peta"]
  pakai --> bagikan["Bagikan lewat link"]
  pakai --> brain["Masukkan ke brain,<br/>lalu susun ringkasan brain"]
  pakai --> rekap["Buat rekap suara"]
```
