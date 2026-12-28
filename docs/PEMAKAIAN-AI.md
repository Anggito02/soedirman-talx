# Pemakaian AI: penyedia, model, dan kegunaannya

Disusun 10 Desember 2026 dari kode di `fase-1`; model teks pindah ke DeepSeek di hari yang sama (`docs/PLAN.md`
bagian 37). Diperbarui 25 Desember 2026 untuk glosarium, summary brain tiga langkah, dan keyterm Deepgram yang dimatikan (bagian 43). Perbarui tabel ini setiap kali model, penyedia, atau tahap AI berubah.

Semua panggilan AI aplikasi lewat `src/lib/ai/`, dan keluarannya divalidasi Zod sebelum disimpan. Pemakaian per
rekaman dicatat lewat `logUsage` (`src/lib/pipeline/store.ts`) dengan nama tahap seperti di kolom "Tahap" di bawah.

## Ringkasan penyedia

| Penyedia | Model | Kelas di `src/lib/ai/` | Kunci / binding | Dipakai untuk |
|---|---|---|---|---|
| Deepgram (API langsung) | `nova-3` (`deepgram/nova-3`) | `DeepgramTranscriber` (`deepgram.ts`) | `DEEPGRAM_API_KEY` | Transkripsi bahasa Indonesia dengan pemisahan pembicara. Glosarium tidak dikirim sebagai `keyterm`: uji swarm 2 menunjukkan Deepgram menyisipkan istilah glosarium di audio yang kurang jelas, jadi opsi `keyterms` bawaannya mati (bagian 43) |
| Cloudflare Workers AI | `@cf/openai/whisper-large-v3-turbo` | `WorkersAiTranscriber` (`workers-ai.ts`) | binding `AI` | Transkripsi bahasa Jawa (`jv`) dan Sunda (`su`), atau semua bahasa bila `DEEPGRAM_API_KEY` kosong. Tanpa pemisahan pembicara; kamus istilah dikirim sebagai `initial_prompt` |
| DeepSeek (API langsung, berbayar) | `deepseek-chat` (`deepseek/deepseek-chat`) | `DeepSeekJsonGenerator` (`deepseek.ts`) | `DEEPSEEK_API_KEY` | Semua pekerjaan teks: ekstraksi, summary, pemeriksaan mutu, bagian khusus/mind map, ringkasan pembicara, naskah rekap, peta brain, saran koneksi. Mode JSON |
| DeepSeek (API langsung, berbayar) | `deepseek-reasoner` (`deepseek/deepseek-reasoner`) | `DeepSeekReasoner` (`deepseek.ts`), lewat `reasoner(env)` | `DEEPSEEK_API_KEY` | Mode berpikir untuk langkah analisis summary brain (teks bebas, bukan JSON; paling lama 15 menit; `max_tokens` 32.000, karena token berpikir ikut dihitung). Tanpa cadangan: bila gagal, summary brain disusun tanpa analisis |
| Cloudflare Workers AI | `@cf/aisingapore/gemma-sea-lion-v4-27b-it` | `WorkersAiJsonGenerator` | binding `AI` | Cadangan model teks: dipakai bila DeepSeek gagal (jaringan, batas laju, saldo habis, balasan tidak sah) atau `DEEPSEEK_API_KEY` kosong |
| Cloudflare Workers AI | `@cf/baai/bge-m3` | `WorkersAiEmbedder` | binding `AI` | Embedding untuk menyatukan konsep brain dan mencari saran koneksi |
| Google Gemini | `gemini-3.8-flash-tts`, suara `Sulafat` | `GeminiSpeechSynthesizer` (`gemini-tts.ts`) | `GEMINI_API_KEY` | Suara rekap audio |

Nama model ada di `WORKERS_AI_MODELS` (`src/lib/ai/workers-ai.ts`), `DeepSeekJsonGenerator.MODEL`, `DeepSeekReasoner.MODEL`,
`DeepgramTranscriber.MODEL`, dan `GEMINI_TTS`.

**Pemilih model teks:** semua pemanggil memakai `textGenerator(env)` (`src/lib/ai/text.ts`). Bila `DEEPSEEK_API_KEY`
diisi, hasilnya `FallbackJsonGenerator` (DeepSeek, lalu Workers AI bila gagal); bila kosong, langsung Workers AI. Di
catatan pemakaian (`usage_log`) kolom model menunjukkan penyedia yang benar-benar menjawab.
Satu panggilan DeepSeek paling lama 120 detik. Bila DeepSeek membalas 401/402 (kunci salah atau saldo habis), DeepSeek
tidak dicoba lagi selama instance itu, log mencatat "kunci atau saldo DeepSeek bermasalah", dan bila cadangan juga gagal
pengguna melihat "Layanan AI sedang tidak tersedia…".
Bila jawaban DeepSeek terpotong di batas `max_tokens` (`finish_reason` = `length`, galat `DeepSeekTruncatedError`),
DeepSeek diminta sekali lagi dengan instruksi `SHORTER_INSTRUCTION` (tulis kira-kira separuh panjangnya), dan baru
beralih ke Workers AI bila percobaan kedua juga gagal (bagian 43). Log mencatat "jawaban terpotong, diminta ulang lebih
ringkas".

**Cadangan transkripsi:** bila Deepgram membalas 401, 402, atau 403 (`DeepgramAccountError`), potongan rekaman
ditranskripsi Whisper tanpa pemisahan pembicara. Kolom `recordings.transcriber` mencatat Whisper, dan halaman rekaman
memberi tanda. Rekaman satu aliran (`stream`) tidak bisa beralih dan gagal dengan pesan "Layanan transkripsi menolak kunci
aksesnya…" (bagian 43).

**Kamus istilah di prompt:** istilah glosarium brain beserta ejaan lain dan artinya (`glossaryEntries`,
`src/lib/glossary/store.ts`) masuk ke prompt ekstraksi, summary, pemeriksaan mutu, bagian khusus, ringkasan pembicara,
dan summary brain lewat `kamusBlock`. AI menulis ejaan bakunya, sedangkan transkrip tidak diubah. Aturan penulisan juga
meminta angka yang tampak kehilangan koma desimal diberi tafsiran ("92 kg (kemungkinan 9,2 kg)"), karena Deepgram
menggabungkan "sembilan koma dua" menjadi 92 untuk bahasa Indonesia.

**Jatah dan biaya:** DeepSeek berbayar per token dari saldo yang diisi di muka (saldo habis = galat 402, lalu cadangan
Workers AI). Workers AI memakai jatah gratis 10.000 neuron per hari, bersama antara server lokal dan produksi; kini
hanya untuk Whisper, bge-m3, dan cadangan teks. Bila habis (galat 4006), `AI_QUOTA_MESSAGE` dilempar dan pengguna
melihat "Jatah AI harian sudah habis…". Gemma-sea-lion dulu dipilih lewat uji teknis 4 (`evals/uji-summary.mjs`);
DeepSeek dipilih pemilik tanpa set uji.

## Rincian per tahap

### Pemrosesan rekaman (`RecordingPipeline`, `src/lib/pipeline/workflow.ts`)

| Tahap (`step.do`) | Model | Isi |
|---|---|---|
| `transkripsi` / `transkripsi-<seq>` | Deepgram nova-3, atau Whisper untuk `jv`/`su` | Audio dari R2 menjadi segmen transkrip. Rekaman satu berkas (stream) wajib Deepgram |
| `ekstraksi-<bagian>` | model teks | Ekstraksi per bagian transkrip (judul, poin, konsep), dengan judul bagian sebelumnya sebagai konteks (`extractionPrompt`) |
| `summary` | model teks | `summarizeWithCheck` (`summarize.ts`): tulis summary berlapis (`summary`), periksa mutu (`periksa-mutu`), dan bila ada masalah serius tulis ulang sekali (`tulis-ulang`) lalu periksa lagi. Jadi 2–4 panggilan |
| `format-jenis` | model teks | Bagian khusus per jenis sesi lewat `buildKhusus` (`format.ts`); ini bahan mind map: rapat (tugas/IBIS), interview (tema-kode-kutipan), pembelajaran (uji diri/topik-konsep-contoh) |
| `pembicara-<n>` | model teks | Ringkasan pokok tiap pembicara (`speakerPrompt`), dilewati bila ucapannya terlalu sedikit. Juga mengusulkan `nama` bila orang itu memperkenalkan diri |
| `versi-brain` | model teks | Memulai `BrainPipeline` untuk versi tim di Collective Brain yang dipilih (lihat di bawah) |
| `saran-koneksi` | bge-m3 + model teks | `aiSuggestDeps` (`src/lib/connections/ai.ts`): embedding rekaman, lalu AI menilai kandidat koneksi ("bila ragu, tidak terkait") |

### Brain (`BrainPipeline`, `src/lib/pipeline/brain.ts`)

| Tahap | Model | Isi |
|---|---|---|
| `gabung-konsep` | bge-m3 + model teks | Menyatukan konsep dari semua rekaman brain: embedding konsep, lalu AI mengonfirmasi pasangan yang mirip (`conceptMatchPrompt`) |
| `analisis` | `deepseek-reasoner` | Analisis lintas rekaman dalam teks bebas (`brainAnalysisPrompt`): fakta per tema, keterkaitan antartema, perbedaan antarrekaman, dan cakupan tiap rekaman. Dilewati bila hanya satu rekaman atau tanpa kunci DeepSeek |
| `susun` | model teks | Menulis summary brain dari bahan dan hasil analisis (`brainSummaryPrompt`, `brainSummarySchema`), termasuk `keterkaitan` dan `perbedaan`. Perbedaan wajib menyebut kedua versi dari dua rekaman atau lebih; butir dengan satu rujukan, atau yang dua angkanya hanya beda koma yang hilang (`isDecimalSlip`), dibuang |
| `periksa` | model teks | Mencocokkan angka, nama, dan rujukan dengan bahan, serta memeriksa setiap butir keterkaitan dan perbedaan dan mencari rekaman yang terlewat (`brainCheckPrompt`, `brainCheckSchema`) |
| `tulis-ulang` | model teks | Bila pemeriksaan menemukan masalah: summary brain ditulis ulang sekali dengan daftar masalahnya. Butir yang disebut pemeriksa wajib dibetulkan atau dihapus. Hasilnya hanya dipakai bila tidak mengosongkan tema, keterkaitan, poin kunci, tindak lanjut, atau peta draf dan tidak mengurangi rekaman yang dirujuk (`keepsDraftContent`). Bagian perbedaan selalu diambil dari draf, dikurangi butir yang ditandai pemeriksa (`settleDifferences`), karena tulis ulang cenderung menghapus semuanya. Jadi 2–4 panggilan, tetap 1 jatah AI pengguna |
| `sesuaikan` | model teks | Summary rekaman versi brain (termasuk versi tim Collective Brain) lewat `summarizeWithCheck`: summary, pemeriksaan mutu, dan tulis ulang bila perlu, ditambah bagian khususnya lewat `buildKhusus` |

### Rekap suara (`RecapPipeline`, `src/lib/pipeline/recap.ts`)

| Tahap | Model | Isi |
|---|---|---|
| `naskah` | model teks | Naskah rekap dari summary dan pokok pembicara (`recapScriptPrompt`) |
| `suara-<i>` | Gemini TTS | Naskah menjadi audio WAV per potongan, lalu digabung |

### Rute API yang memanggil AI langsung

| Rute | Model | Isi |
|---|---|---|
| `POST /api/recordings/[id]/format` | model teks | "Perbarui mind map": susun ulang bagian khusus rekaman lama |
| `POST /api/recordings/[id]/suggestions` | bge-m3 + model teks | Hitung ulang saran koneksi |

## Di luar aplikasi (evaluasi)

| Berkas | Penyedia | Isi |
|---|---|---|
| `evals/set-uji.ts` (`npm run eval`) | Workers AI lewat REST (`RestAiRunner`, `workers-ai-rest.ts`) dengan akun uji `SET_UJI_CF_ACCOUNT_ID` / `SET_UJI_CF_API_TOKEN`, bukan akun aplikasi | Set uji summary dan skor rubrik (bagian 24), termasuk pemeriksaan mutu |
| `evals/uji-summary.mjs` | Workers AI lewat rute sementara di server lokal | Uji teknis 4: membandingkan gpt-oss-120b, gpt-oss-20b, gemma-sea-lion, qwen3-30b |

`src/lib/pipeline/prompts.ts` berisi semua instruksi AI. Mengubahnya wajib menjalankan set uji.

## Yang tidak memakai AI

Peta konsep berawan rekaman diambil dari lapisan `peta` summary. Kelompok konsep brain (Louvain), editor peta,
link berbagi, penyamaran nama pembicara, dan baca offline tidak memanggil AI.
