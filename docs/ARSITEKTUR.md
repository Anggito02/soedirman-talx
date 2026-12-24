# Arsitektur

Gambaran bagian-bagian sistem dan hubungannya. Alur kerjanya langkah demi langkah ada di [ALUR.md](ALUR.md), dan
tabelnya di [DATABASE.md](DATABASE.md).

## 1. Sistem dan layanan luar

```mermaid
flowchart LR
  browser["Browser<br/>React 19, PWA"]
  subgraph cf["Cloudflare"]
    worker["Worker<br/>halaman dan rute API"]
    wf["Workflows<br/>pemrosesan di belakang"]
    r2[("R2<br/>audio dan rekap")]
    wai["Workers AI<br/>Whisper, bge-m3, cadangan teks"]
  end
  subgraph neon["Neon"]
    auth["Neon Auth"]
    pg[("Postgres<br/>RLS dan pgvector")]
  end
  dg["Deepgram<br/>transkripsi"]
  ds["DeepSeek<br/>semua pekerjaan teks"]
  gm["Gemini<br/>suara rekap"]

  browser -->|"HTTPS"| worker
  worker -->|"memulai"| wf
  worker --> r2
  worker --> pg
  worker --> auth
  wf --> r2
  wf --> pg
  wf --> wai
  wf --> dg
  wf --> ds
  wf --> gm
```

Browser hanya berbicara dengan Worker. Kunci layanan luar tidak pernah sampai ke browser. Dua rute API juga memanggil
AI langsung, yaitu bagian khusus dan saran koneksi. Rinciannya di [PEMAKAIAN-AI.md](PEMAKAIAN-AI.md).

Titik masuk Worker adalah `src/worker.ts`. Berkas itu menyatukan tiga hal:

- aplikasi web dari vinext, yang balasannya diberi header keamanan;
- tiga kelas Workflow: `RecordingPipeline`, `RecapPipeline`, dan `BrainPipeline`;
- tugas harian yang menghapus link berbagi kedaluwarsa.

Binding dan rahasia didaftarkan di `cloudflare.config.ts`.

## 2. Lapisan kode

```mermaid
flowchart TD
  page["Halaman<br/>src/app/**/page.tsx"]
  comp["Komponen<br/>src/components/"]
  route["Rute API<br/>src/app/api/"]
  pipe["Pemrosesan<br/>src/lib/pipeline/"]
  domain["Aturan dan kueri per bidang<br/>src/lib/bidang/"]
  ai["Penyedia AI<br/>src/lib/ai/"]
  db["Akses database<br/>src/lib/db/"]

  page --> comp
  page -->|"membaca"| domain
  comp -->|"fetch"| route
  route -->|"userRoute, Zod"| domain
  route -->|"memulai Workflow"| pipe
  pipe --> domain
  pipe --> ai
  pipe --> db
  domain --> ai
  domain --> db
```

| Lapisan | Tugas | Yang tidak boleh |
|---|---|---|
| Halaman | Memeriksa login, membaca data, menyusun tampilan di server | Menulis data |
| Komponen | Interaksi di browser | Mengimpor kode server |
| Rute API | Memeriksa masukan, memanggil bidangnya, menyusun balasan | Mengimpor `src/lib/db` atau `drizzle-orm` (dijaga ESLint) |
| Bidang | Aturan bisnis dan kueri | Memanggil SDK penyedia AI langsung |
| Pemrosesan | Mengurutkan tahap panjang dan mengulang yang gagal | Menyimpan keluaran AI tanpa validasi Zod |
| AI | Satu-satunya pintu ke penyedia AI | |
| Database | Menjalankan kueri dengan identitas pengguna | |

## 3. Peta modul

```mermaid
flowchart TD
  share["share"] --> brains["brains"]
  share --> maps["maps"]
  brains --> pipeline["pipeline"]
  pipeline --> maps
  pipeline --> glossary["glossary"]
  pipeline --> connections["connections"]
  pipeline --> prefs["prefs"]
  pipeline --> quota["quota"]
  connections --> concepts["concepts"]
  maps --> recordings["recordings"]
  concepts --> recordings
  recordings --> quota
```

Panahnya berarti "memakai", dan hanya hubungan utama yang digambar.

| Modul di `src/lib/` | Isi |
|---|---|
| `recordings/` | Rekaman, potongan audio, perekam, pemutar, penyusun mind map dan peta konsep |
| `pipeline/` | Tiga Workflow, tahap-tahapnya (`stages/`), instruksi AI (`prompts.ts`), skema keluaran AI (`schemas.ts`) |
| `brains/` | Brain, anggota, undangan, versi summary per brain |
| `concepts/` | Penyatuan konsep dan peta gabungan brain |
| `connections/` | Saran koneksi antarbrain |
| `maps/` | Suntingan mind map dan peta konsep, kunci penyunting, segel versi AI |
| `glossary/` | Kamus istilah dan pembelajaran dari koreksi |
| `share/` | Link berbagi: salinan isi, enkripsi token, masa berlaku |
| `quota/` | Batas harian dan giliran transkripsi |
| `search/` | Pencarian di brain |
| `feedback/`, `prefs/` | Penilaian summary; preferensi summary |
| `auth/`, `account/` | Sesi login; pembuatan profil dan Main Brain |
| `admin/` | Peran admin, aplikasi API dan secret-nya, daftar pengguna untuk admin |
| `oauth/` | Server otorisasi OAuth 2.0: PKCE, token, endpoint token, aplikasi terhubung |
| `api-v1/` | API untuk aplikasi lain: pembungkus token Bearer (`v1Route`), intisari, dan dokumen OpenAPI |
| `api/` | Pembungkus rute (`userRoute`), pembaca isi permintaan, bentuk galat |
| `db/` | Skema Drizzle, `withUser`, `readAsUser`, `firstRow` |
| `i18n/`, `theme/`, `pwa/`, `security/` | Bahasa, tema, pemakaian di HP, header keamanan |

Tanda pemuatan ada di `src/components/loading/` (kerangka), `src/components/nav/link-pending.tsx`, dan
`src/components/nav/navigation-progress.tsx` (bilah kemajuan global); aturannya di PLAN bagian 42.

## 4. Kelas pemrosesan dan penyedia AI

```mermaid
classDiagram
  class RecordingPipeline {
    +run(event, step)
    -runUnit(event, step)
    -handOff(event, step, patch)
  }
  class BrainPipeline {
    +run(event, step)
    -adaptRecording(...)
  }
  class RecapPipeline {
    +run(event, step)
  }
  class Transcriber {
    <<interface>>
    +transcribe(input)
  }
  class JsonGenerator {
    <<interface>>
    +generate(request)
  }
  class DeepgramTranscriber
  class WorkersAiTranscriber
  class FallbackJsonGenerator
  class DeepSeekJsonGenerator
  class WorkersAiJsonGenerator
  class WorkersAiEmbedder
  class GeminiSpeechSynthesizer

  class Embedder {
    <<interface>>
    +embed(texts)
  }
  class SpeechSynthesizer {
    <<interface>>
    +synthesize(input)
  }
  Embedder <|.. WorkersAiEmbedder
  SpeechSynthesizer <|.. GeminiSpeechSynthesizer
  Transcriber <|.. DeepgramTranscriber
  Transcriber <|.. WorkersAiTranscriber
  JsonGenerator <|.. FallbackJsonGenerator
  JsonGenerator <|.. DeepSeekJsonGenerator
  JsonGenerator <|.. WorkersAiJsonGenerator
  FallbackJsonGenerator --> DeepSeekJsonGenerator : utama
  FallbackJsonGenerator --> WorkersAiJsonGenerator : cadangan
  RecordingPipeline ..> Transcriber
  RecordingPipeline ..> JsonGenerator
  RecordingPipeline ..> WorkersAiEmbedder
  BrainPipeline ..> JsonGenerator
  BrainPipeline ..> WorkersAiEmbedder
  RecapPipeline ..> JsonGenerator
  RecapPipeline ..> GeminiSpeechSynthesizer
```

Pemanggil meminta model teks lewat `textGenerator(env)` di `src/lib/ai/text.ts`, jadi tidak perlu tahu penyedia mana
yang menjawab. Kelas perekam di browser, `CaptureSession`, tidak bergantung pada React sehingga bisa dites sendiri.

## 5. Keamanan

```mermaid
flowchart LR
  req["Permintaan"] --> sesi{"Sesi sah?"}
  sesi -->|"Tidak"| r401["401 atau ke /masuk"]
  sesi -->|"Ya"| zod{"Masukan sah?"}
  zod -->|"Tidak"| r400["400"]
  zod -->|"Ya"| kuota{"Jatah harian ada?"}
  kuota -->|"Habis"| r429["429"]
  kuota -->|"Ada"| rls{"RLS mengizinkan?"}
  rls -->|"Tidak"| r404["404 atau 403"]
  rls -->|"Ya"| ok["Data"]
```

Pemeriksaan jatah hanya ada di rute yang membuat rekaman atau memakai AI.

- **Identitas** selalu berasal dari Neon Auth; cookie hanya dipakai untuk memutuskan perlu bertanya atau tidak.
- **Database** menjaga hak akses sendiri lewat Row Level Security, jadi rute yang keliru tetap tidak membocorkan data.
- **Token** undangan dan link berbagi disimpan sebagai hash SHA-256. Token link berbagi juga disimpan terenkripsi
  (`SHARE_TOKEN_KEY`) supaya bisa disalin lagi.
- **Keluaran AI** divalidasi Zod dan ditampilkan sebagai teks biasa.
- **Header keamanan** dipasang di `src/lib/security/headers.ts`. CSP lengkap masih mode lapor.
- **Akun nonaktif** ditolak di database: `set_app_user` dipanggil di setiap `readAsUser` dan `withUser`, dan
  `userRoute` menerjemahkan penolakannya menjadi 403.
- **Admin** tidak melewati RLS: izinnya diperiksa fungsi database (`admin_can`), dan data pengguna untuk admin hanya
  berupa nama, email, dan angka pemakaian. Secret aplikasi API disimpan sebagai hash SHA-256.
- **OAuth** memakai authorization code dengan PKCE S256 wajib. Kode, token akses, dan token refresh hanya disimpan
  sebagai hash; token refresh diputar dan pemakaian ulangnya mencabut seluruh rangkaian. Scope token selalu diiriskan
  dengan scope aplikasi saat ini. Persetujuan dikirim sebagai JSON dengan pemeriksaan `Origin`. Cron harian menghapus
  kode dan token yang kedaluwarsa.

## 6. Batas paket gratis yang membentuk rancangan

| Batas | Pengaruhnya pada kode |
|---|---|
| 50 permintaan keluar per pemanggilan Worker | Pemrosesan rekaman berantai: satu unit kecil per instance (`src/lib/pipeline/chain.ts`) |
| CPU per permintaan terbatas | Hashing sandi dikerjakan Neon Auth; peta besar dihitung di browser |
| Permintaan Worker paling besar 100 MB | Audio di-upload per potongan, paling besar 25 MB |
| 10.000 neuron Workers AI per hari | Dipakai hemat: transkripsi Jawa dan Sunda, embedding, dan cadangan teks |

## 7. Rilis

```mermaid
flowchart LR
  kode["Commit di fase-1"] --> cek["npm run check<br/>npm run test:db"]
  cek --> push["Push ke fase-1"]
  push --> ci["GitHub Actions:<br/>build dan check"]
  push --> gate["release-gate"]
  gate --> izin{"Izin pemilik?"}
  izin -->|"Ya"| main["Fast-forward ke main"]
  main --> deploy["Cloudflare men-deploy<br/>ke produksi"]
  izin -->|"Belum"| kode
```

Server lokal dan produksi memakai database yang sama. Karena itu migrasi harus bersifat menambah, dan dijalankan
sebelum kode yang membutuhkannya di-deploy.
