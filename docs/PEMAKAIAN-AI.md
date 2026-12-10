# Pemakaian AI: penyedia, model, dan kegunaannya

Disusun 10 Desember 2026 dari kode di `fase-1`. Perbarui tabel ini setiap kali model, penyedia, atau tahap AI berubah.

Semua panggilan AI aplikasi lewat `src/lib/ai/`, dan keluarannya divalidasi Zod sebelum disimpan. Pemakaian per
rekaman dicatat lewat `logUsage` (`src/lib/pipeline/store.ts`) dengan nama tahap seperti di kolom "Tahap" di bawah.

## Ringkasan penyedia

| Penyedia | Model | Kelas di `src/lib/ai/` | Kunci / binding | Dipakai untuk |
|---|---|---|---|---|
| Deepgram (API langsung) | `nova-3` (`deepgram/nova-3`) | `DeepgramTranscriber` (`deepgram.ts`) | `DEEPGRAM_API_KEY` | Transkripsi bahasa Indonesia dengan pemisahan pembicara |
| Cloudflare Workers AI | `@cf/openai/whisper-large-v3-turbo` | `WorkersAiTranscriber` (`workers-ai.ts`) | binding `AI` | Transkripsi bahasa Jawa (`jv`) dan Sunda (`su`), atau semua bahasa bila `DEEPGRAM_API_KEY` kosong. Tanpa pemisahan pembicara; kamus istilah dikirim sebagai `initial_prompt` |
| Cloudflare Workers AI | `@cf/aisingapore/gemma-sea-lion-v4-27b-it` | `WorkersAiJsonGenerator`, `WorkersAiSummarizer` | binding `AI` | Semua pekerjaan teks: ekstraksi, summary, pemeriksaan mutu, bagian khusus/mind map, ringkasan pembicara, naskah rekap, peta brain, saran koneksi |
| Cloudflare Workers AI | `@cf/baai/bge-m3` | `WorkersAiEmbedder` | binding `AI` | Embedding untuk menyatukan konsep brain dan mencari saran koneksi |
| Google Gemini | `gemini-3.8-flash-tts`, suara `Sulafat` | `GeminiSpeechSynthesizer` (`gemini-tts.ts`) | `GEMINI_API_KEY` | Suara rekap audio |

Nama model ada di `WORKERS_AI_MODELS` (`src/lib/ai/workers-ai.ts`), `DeepgramTranscriber.MODEL`, dan `GEMINI_TTS`.

**Jatah:** Workers AI memakai jatah gratis 10.000 neuron per hari, bersama antara server lokal dan produksi. Bila habis
(galat 4006), `AI_QUOTA_MESSAGE` dilempar dan pengguna melihat "Jatah AI harian sudah habis…". Pilihan
gemma-sea-lion berasal dari uji teknis 4 (paling setia pada sumber, `evals/uji-summary.mjs`).

## Rincian per tahap

### Pemrosesan rekaman (`RecordingPipeline`, `src/lib/pipeline/workflow.ts`)

| Tahap (`step.do`) | Model | Isi |
|---|---|---|
| `transkripsi` / `transkripsi-<seq>` | Deepgram nova-3, atau Whisper untuk `jv`/`su` | Audio dari R2 menjadi segmen transkrip. Rekaman satu berkas (stream) wajib Deepgram |
| `ekstraksi-<bagian>` | gemma-sea-lion | Ekstraksi per bagian transkrip (judul, poin, konsep), dengan judul bagian sebelumnya sebagai konteks (`extractionPrompt`) |
| `summary` | gemma-sea-lion | `summarizeWithCheck` (`summarize.ts`): tulis summary berlapis (`summary`), periksa mutu (`periksa-mutu`), dan bila ada masalah serius tulis ulang sekali (`tulis-ulang`) lalu periksa lagi. Jadi 2–4 panggilan |
| `format-jenis` | gemma-sea-lion | Bagian khusus per jenis sesi lewat `buildKhusus` (`format.ts`); ini bahan mind map: rapat (tugas/IBIS), interview (tema-kode-kutipan), pembelajaran (uji diri/topik-konsep-contoh) |
| `pembicara-<n>` | gemma-sea-lion | Ringkasan pokok tiap pembicara (`speakerPrompt`), dilewati bila ucapannya terlalu sedikit |
| `versi-brain` | gemma-sea-lion | Memulai `BrainPipeline` untuk versi tim di Collective Brain yang dipilih (lihat di bawah) |
| `saran-koneksi` | bge-m3 + gemma-sea-lion | `workersAiSuggestDeps` (`src/lib/connections/ai.ts`): embedding rekaman, lalu AI menilai kandidat koneksi ("bila ragu, tidak terkait") |

### Brain (`BrainPipeline`, `src/lib/pipeline/brain.ts`)

| Tahap | Model | Isi |
|---|---|---|
| `gabung-konsep` | bge-m3 + gemma-sea-lion | Menyatukan konsep dari semua rekaman brain: embedding konsep, lalu AI mengonfirmasi pasangan yang mirip (`conceptMatchPrompt`) |
| `susun` | gemma-sea-lion | "Susun ringkasan brain" (`brainSummarySchema`) |
| `sesuaikan` | gemma-sea-lion | Summary rekaman versi tim untuk Collective Brain (`summarySchema`), ditambah bagian khususnya lewat `buildKhusus` |

### Rekap suara (`RecapPipeline`, `src/lib/pipeline/recap.ts`)

| Tahap | Model | Isi |
|---|---|---|
| `naskah` | gemma-sea-lion | Naskah rekap dari summary dan pokok pembicara (`recapScriptPrompt`) |
| `suara-<i>` | Gemini TTS | Naskah menjadi audio WAV per potongan, lalu digabung |

### Rute API yang memanggil AI langsung

| Rute | Model | Isi |
|---|---|---|
| `POST /api/recordings/[id]/format` | gemma-sea-lion | "Perbarui mind map": susun ulang bagian khusus rekaman lama |
| `POST /api/recordings/[id]/suggestions` | bge-m3 + gemma-sea-lion | Hitung ulang saran koneksi |

## Di luar aplikasi (evaluasi)

| Berkas | Penyedia | Isi |
|---|---|---|
| `evals/set-uji.ts` (`npm run eval`) | Workers AI lewat REST (`RestAiRunner`, `workers-ai-rest.ts`) dengan akun uji `SET_UJI_CF_ACCOUNT_ID` / `SET_UJI_CF_API_TOKEN`, bukan akun aplikasi | Set uji summary dan skor rubrik (bagian 24), termasuk pemeriksaan mutu |
| `evals/uji-summary.mjs` | Workers AI lewat rute sementara di server lokal | Uji teknis 4: membandingkan gpt-oss-120b, gpt-oss-20b, gemma-sea-lion, qwen3-30b |

`src/lib/pipeline/prompts.ts` berisi semua instruksi AI. Mengubahnya wajib menjalankan set uji.

## Yang tidak memakai AI

Peta konsep berawan rekaman diambil dari lapisan `peta` summary. Kelompok konsep brain (Louvain), editor peta,
link berbagi, penyamaran nama pembicara, dan baca offline tidak memanggil AI.
