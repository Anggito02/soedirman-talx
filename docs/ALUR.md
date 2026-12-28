# Alur kerja di dalam kode

Diagram urutan untuk alur yang melibatkan banyak berkas. Mulailah dari sini bila ingin menelusuri "apa yang terjadi
setelah tombol ini ditekan".

## 1. Rute API

Semua rute yang butuh login memakai pola yang sama (`src/lib/api/route.ts`).

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as Rute (userRoute)
  participant N as Neon Auth
  participant S as src/lib/bidang/store.ts
  participant P as Postgres
  B->>R: permintaan dengan cookie sesi
  R->>N: getSession
  alt belum masuk
    R-->>B: 401
  else sudah masuk
    R->>R: parseBody dengan skema Zod
    R->>S: panggil fungsi bidang
    S->>P: withUser atau readAsUser
    P->>P: peran app_user, app.user_id, RLS
    P-->>S: baris yang boleh dilihat
    S-->>R: hasil atau null
    R-->>B: JSON atau galat berbahasa Indonesia
  end
```

Browser menerjemahkan pesan galat dengan kamus `src/lib/i18n/en.ts` bila antarmukanya berbahasa Inggris.

## 2. Merekam sampai masuk antrean

```mermaid
sequenceDiagram
  participant U as Pengguna
  participant C as CaptureSession
  participant I as IndexedDB
  participant A as Rute API
  participant R2 as R2
  participant D as Postgres
  participant W as RecordingPipeline
  U->>A: POST /api/recordings
  A->>D: ambil jatah harian, buat rekaman
  A-->>U: id dan tata letak audio
  loop tiap 5 menit
    C->>I: simpan potongan
    C->>A: PUT /chunks/:seq
    A->>A: periksa ukuran dan jenis dari isi file
    A->>R2: simpan audio
    A->>D: catat potongan
    C->>I: hapus potongan yang sudah ter-upload
  end
  U->>A: POST /finish
  A->>D: uploading menjadi queued
  A->>W: mulai Workflow
```

**Dua tata letak audio** (`recordings.layout`):

| Tata letak | Dipakai untuk | Cara memotong |
|---|---|---|
| `stream` | Deepgram | Irisan berurutan dari satu berkas, supaya label pembicara konsisten |
| `standalone` | Whisper (Jawa, Sunda) dan file upload kecil | Tiap potongan berkas utuh; rekaman langsung bertumpang-tindih 2 detik |

**Bila Deepgram menolak kunci** (401, 402, atau 403; bagian 43): potongan `standalone` ditranskripsi ulang dengan
Whisper tanpa label pembicara, `recordings.transcriber` mencatat Whisper, dan halaman rekaman memberi tanda. Rekaman
`stream` tidak bisa beralih, karena irisannya bukan berkas utuh, jadi gagal dengan pesan yang meminta pengguna
menghubungi pengelola lalu memproses ulang.

## 3. Pemrosesan rekaman yang berantai

Satu pemanggilan Worker hanya boleh membuat 50 permintaan keluar. Karena itu setiap instance `RecordingPipeline`
mengerjakan satu unit, menyimpan hasilnya, lalu memulai instance berikutnya. Pemilihan unitnya adalah fungsi murni di
`src/lib/pipeline/chain.ts`.

```mermaid
flowchart TD
  mulai(["Instance mulai"]) --> baca["siapkan, periksa-tahap:<br/>baca hasil yang sudah tersimpan"]
  baca --> t{"Ada audio belum<br/>ditranskripsi?"}
  t -->|"Ya"| trans["transkripsi"]
  t -->|"Tidak"| diminta{"Summary sudah<br/>diminta?"}
  diminta -->|"Belum"| siap(["Transkrip siap, berhenti"])
  diminta -->|"Sudah"| e{"Ada bagian belum<br/>diekstrak?"}
  e -->|"Ya"| ekstrak["ekstraksi, 3 bagian"]
  e -->|"Tidak"| s{"Summary ada?"}
  s -->|"Belum"| sum["summary dan<br/>pemeriksaan mutu"]
  s -->|"Ada"| f{"Bagian khusus ada?"}
  f -->|"Belum"| form["format-jenis"]
  f -->|"Ada"| p{"Ada pembicara belum<br/>dirangkum?"}
  p -->|"Ya"| pemb["pembicara, 3 orang"]
  p -->|"Tidak"| selesai["selesai, versi brain,<br/>saran koneksi"]
  selesai --> akhir(["Rantai berakhir"])
  trans --> lanjut["lanjutkan: mulai instance baru"]
  ekstrak --> lanjut
  sum --> lanjut
  form --> lanjut
  pemb --> lanjut
  lanjut --> mulai
```

- **Proses ulang** memulai rantai baru. Unit yang hasilnya sudah tersimpan dilewati, jadi pekerjaan tidak diulang dari
  nol.
- **Nama langkah** (`step.do`) tidak boleh diubah sembarangan. Instance yang sedang berjalan saat deploy melanjutkan dari
  nama langkah yang sudah tercatat.
- **Rantai dibatasi** 100 instance.

## 4. Giliran transkripsi dan batas audio

Hanya satu rekaman per pengguna yang ditranskripsi pada satu waktu. Dengan begitu batas 5 jam per hari memakai lama audio
yang benar-benar tercatat, bukan durasi kiriman browser.

```mermaid
sequenceDiagram
  participant A as Rekaman A
  participant B as Rekaman B
  participant D as Postgres
  A->>D: startTranscription (kunci per pengguna)
  D-->>A: start, status transcribing
  B->>D: startTranscription
  D-->>B: wait
  loop tiap menit
    B->>D: startTranscription
    D-->>B: wait
  end
  A->>D: catat lama audio di usage_log
  A->>D: status bukan transcribing lagi
  B->>D: startTranscription
  alt audio hari ini di bawah 5 jam
    D-->>B: start
  else batas tercapai
    D-->>B: quota
    B->>D: status failed, bisa diproses ulang besok
  end
```

Aturannya ada di `takeTranscriptionTurn` (`src/lib/quota/store.ts`):

- rekaman lain yang tidak berubah lebih dari 45 menit dianggap macet dan tidak menahan giliran;
- rekaman yang sudah mulai selalu diselesaikan, kecuali audio hari itu melewati 9 jam;
- setelah 10 pemeriksaan, penantian dilanjutkan instance baru. Transkripsinya juga dimulai di instance baru, supaya
  jatah permintaannya masih utuh.

## 5. Dari transkrip menjadi summary

```mermaid
flowchart TD
  seg["Segmen transkrip"] --> bagian["Bagian per topik<br/>parts.ts"]
  bagian --> eks["Ekstraksi per bagian<br/>poin, konsep, kutipan"]
  eks --> tulis["Tulis summary<br/>lima lapis"]
  konteks["Konteks dan preferensi<br/>Main Brain"] --> tulis
  tulis --> periksa{"Pemeriksaan mutu"}
  periksa -->|"Masalah serius"| ulang["Tulis ulang sekali"]
  ulang --> bersih
  periksa -->|"Lulus"| bersih["Buang butir tanpa sumber<br/>postprocess.ts"]
  bersih --> simpan[("summaries.layers")]
  simpan --> khusus["Bagian khusus<br/>per jenis sesi"]
  khusus --> peta["Mind map dan<br/>peta konsep"]
```

Transkrip dan ekstraksi **netral**: dibuat sekali per rekaman tanpa konteks pribadi. Konteks brain baru dipakai saat
menulis summary. Itu sebabnya menambahkan rekaman ke brain lain tidak perlu mentranskripsi ulang, dan pengetahuan
pribadi tidak bocor ke brain bersama.

## 6. Summary brain

```mermaid
sequenceDiagram
  participant U as Pengguna
  participant A as POST /api/brains/:id/summary
  participant W as BrainPipeline
  participant AI as Penyedia AI
  participant D as Postgres
  U->>A: Susun ringkasan brain
  A->>D: ambil jatah AI, tandai processing
  A->>W: mulai Workflow
  W->>D: baca peta dan summary semua rekaman
  W->>AI: embedding konsep (bge-m3)
  W->>AI: konfirmasi pasangan yang mirip
  W->>D: simpan konsep dan hubungan gabungan
  opt lebih dari satu rekaman dan ada kunci DeepSeek
    W->>AI: analisis lintas rekaman (deepseek-reasoner)
  end
  W->>AI: tulis summary brain dari bahan dan analisis
  W->>AI: periksa angka, nama, dan rekaman yang terlewat
  opt ada masalah
    W->>AI: tulis ulang sekali dengan daftar masalah
  end
  Note over W: perbedaan dari draf, buang yang ditandai pemeriksa
  W->>D: simpan, tandai done
  loop sampai selesai
    U->>A: GET status
  end
```

Peta rekaman yang sudah disunting manusia dipakai sebagai bahan, menggantikan peta otomatisnya. Bahan summary brain
(bagian 43) memuat isi tiap topik, tindak lanjut, hubungan peta, pokok tiap pembicara, jenis sesi, dan kamus istilah
brain. Setiap langkah memuat ulang bahan dari database, jadi keluaran langkah Workflow tetap kecil. Bila analisis atau
pemeriksaan gagal, summary brain tetap disusun tanpa langkah itu. Kelas yang sama juga
menyusun **versi brain** sebuah rekaman bila diberi `recordingId`.

## 7. Menyunting peta

```mermaid
sequenceDiagram
  participant E as Penyunting
  participant L as Orang lain
  participant P as POST /recordings/:id/peta
  participant D as map_edits
  E->>P: aksi kunci
  P->>D: pegang kunci 2 menit
  D-->>E: dokumen dan versinya
  L->>P: aksi kunci
  D-->>L: sedang disunting oleh E
  loop selama halaman terbuka
    E->>P: aksi perpanjang
  end
  E->>P: aksi simpan dengan nomor versi
  alt versi masih cocok
    P->>D: simpan, versi bertambah
  else versi sudah berubah
    P-->>E: ditolak, muat versi terbaru
  end
  E->>P: aksi lepas
```

## 8. Link berbagi

```mermaid
sequenceDiagram
  participant P as Pembuat
  participant A as POST /recordings/:id/shares
  participant D as share_links
  participant T as Penerima tanpa login
  P->>A: versi, masa berlaku, samarkan nama
  A->>A: susun salinan summary dan peta
  A->>D: simpan salinan, hash token, token terenkripsi
  A-->>P: /bagikan/token
  T->>D: open_share_link(hash)
  alt berlaku
    D-->>T: salinan dan suntingan peta terbaru
  else kedaluwarsa, dicabut, atau tidak ada
    D-->>T: halaman yang sama untuk ketiganya
  end
  Note over D: tugas harian menghapus link yang sudah mati
```

## 9. Rekap suara

```mermaid
flowchart LR
  sum["Summary dan<br/>pokok pembicara"] --> naskah["naskah<br/>model teks"]
  naskah --> suara["suara-0, suara-1, …<br/>Gemini, per paragraf"]
  suara --> gabung["gabung<br/>satu WAV di R2"]
  gabung --> bersih["bersihkan-bagian"]
```

## 10. Admin dan akun nonaktif

```mermaid
sequenceDiagram
  participant A as Admin
  participant R as Rute /api/admin
  participant D as Database
  participant U as Pengguna nonaktif
  A->>R: PATCH pengguna { disabled: true }
  R->>D: withUser → set_app_user(admin)
  R->>D: admin_set_user_disabled(id, true)
  D-->>D: admin_can('users')? bukan diri sendiri? bukan superadmin?
  D-->>R: profiles.disabled_at diisi
  U->>R: permintaan apa pun
  R->>D: set_app_user(pengguna)
  D-->>R: galat UA403
  R-->>U: 403 "Akun ini dinonaktifkan admin."
```

Halaman admin memeriksa peran lewat `requireAdmin` (404 bila tidak berhak), tetapi izin sebenarnya selalu diperiksa
lagi oleh database: kebijakan `api_clients` dan fungsi `admin_*` (`docs/PLAN.md` bagian 41).

## 11. Menghubungkan aplikasi lain (OAuth)

```mermaid
sequenceDiagram
  participant A as Aplikasi lain
  participant P as Pengguna
  participant S as Soedirman-Talx
  participant D as Database
  A->>P: buka /oauth/authorize + code_challenge
  P->>S: masuk (bila belum), lihat nama aplikasi dan izinnya
  P->>S: Izinkan
  S->>D: oauth_authorize: izin dicatat, kode 10 menit
  S-->>A: redirect_uri?code=…&state=…
  A->>S: POST /api/oauth/token (secret + code_verifier)
  S->>D: oauth_exchange_code: secret, PKCE, redirect, sekali pakai
  S-->>A: access_token 1 jam + refresh_token 30 hari
  A->>S: POST /api/oauth/token (refresh_token)
  S->>D: oauth_refresh: token lama dicabut, pasangan baru diberikan
```

Kode atau token refresh yang dipakai ulang mencabut seluruh rangkaiannya tanpa melempar galat, supaya pencabutan itu
tidak ikut dibatalkan (migrasi `0042`). Mencabut izin di Pengaturan, menonaktifkan aplikasi, atau menonaktifkan akun
langsung mematikan semua tokennya.

## 12. Merekam dari aplikasi lain (API v1)

```mermaid
sequenceDiagram
  participant A as Aplikasi lain
  participant V as Rute /api/v1
  participant D as Database
  participant R2 as R2
  participant W as RecordingPipeline
  A->>V: POST /recordings (Bearer, Idempotency-Key)
  V->>D: oauth_resolve_access, lalu jatah aplikasi dan jatah pengguna
  V-->>A: 201 id dan layout
  loop tiap potongan
    A->>V: PUT /recordings/{id}/chunks/{seq}
    V->>V: acceptChunk: ukuran, jenis dari isi, milik aplikasi ini
    V->>R2: simpan audio
  end
  A->>V: POST /recordings/{id}/finish
  V->>W: mulai Workflow (sama dengan rekaman web)
  loop polling
    A->>V: GET /recordings/{id}
    V-->>A: status + Retry-After
  end
  A->>V: GET /recordings/{id}/intisari
  V-->>A: Inti, poin kunci, mind map
```

Perekam web dan API v1 memakai fungsi unggah yang sama (`src/lib/recordings/chunk-upload.ts`), jadi pemeriksaan
ukuran dan jenis file tidak bisa berbeda.
