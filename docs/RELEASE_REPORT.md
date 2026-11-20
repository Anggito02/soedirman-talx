# Laporan Release Gate

- **Tanggal:** 20 November 2026 (gate penutup Fase 2, putaran pertama)
- **Commit:** `d26d17c` (cabang `fase-1`). Gate sebelumnya (`39fb883`, 17 November) GO dengan catatan.
- **Cakupan:** Fase 1 dan seluruh Fase 2, dengan sorotan pada potongan kelima (penggabungan konsep dengan embedding)
  dan keenam (profil pengetahuan Main Brain, summary rekaman per brain).

## Vonis: NO-GO

Tahap 1 lulus seluruhnya. Tahap 2 menemukan **1 HIGH**: penggabungan konsep bisa gagal menemukan konsep yang sama
setelah jumlah brain di database bertambah. Perlu diperbaiki sebelum merge ke `main`.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus, 91 tes |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus, 69 tes |
| `npx playwright test` | Lulus, 7 tes. Percobaan pertama gagal karena dev server sisa sesi lain memakai port; percobaan kedua satu tes kena batas waktu saat kompilasi pertama; percobaan ketiga lulus semua. |
| `npm audit --omit=dev` | 13 moderate, tanpa high/critical (sama seperti gate sebelumnya) |
| `git ls-files` file rahasia | Hanya `.env.example` |

## Tahap 2 — Temuan

Pemeriksa: code-reviewer (AMAN), security-reviewer, performance-optimizer, typescript-reviewer,
react-reviewer (AMAN), database-reviewer. Tidak ada CRITICAL.

### HIGH

1. **Pencarian tetangga terdekat lewat HNSW tersaring `brain_id` setelah pemindaian** — `src/lib/concepts/store.ts:96-101`
   Indeks `concepts_embedding_idx` mencakup semua brain. Bila perencana kueri memakai indeks itu, filter `brain_id`
   dan RLS baru diterapkan pada sekitar 40 kandidat teratas (`hnsw.ef_search` bawaan). Saat database berisi banyak
   brain, kandidat itu bisa semuanya milik brain lain sehingga hasilnya kosong, konsep yang sama dianggap baru, dan
   peta pengetahuan berisi duplikat. Tes saat ini tidak menangkapnya karena datanya sedikit.
   Saran: di transaksi kueri itu jalankan `set local hnsw.iterative_scan = relaxed_order` (pgvector 0.8 ke atas)
   dan naikkan `hnsw.ef_search`. Cara lain: paksa pemindaian per brain, karena jumlah konsep per brain kecil.

### MEDIUM

1. **Galat AI tidak-retryable di langkah `gabung-konsep` tetap dicoba ulang, lalu ditelan tanpa log** —
   `src/lib/pipeline/brain.ts:42-67`, `:126`. Bungkus dengan `NonRetryableError` seperti langkah `susun`, dan catat
   galatnya (brainId, jenis galat) agar kegagalan berulang terlihat.
2. **Konfirmasi pasangan konsep dikirim sekali dengan `maxTokens: 500`** — `src/lib/pipeline/brain.ts:53-58`.
   Pasangan "abu-abu" yang banyak membuat JSON terpotong dan penggabungan gagal diam-diam. Pecah per sekitar 20
   pasangan.
3. **Tulis penggabungan satu pernyataan per baris** — `src/lib/concepts/store.ts:170-219`. Brain besar bisa menjadi
   ribuan round trip dalam satu transaksi. Gabungkan per tabel dengan `unnest`.
4. **POST summary versi brain tanpa jeda atau kuota** —
   `src/app/api/brains/[id]/recordings/[recordingId]/summary/route.ts:41-60`. Pemanggilan ulang setelah selesai
   menghabiskan kuota Workers AI. Tambahkan jeda minimal atau kuota harian.
5. **`concept_recordings` belum punya tes RLS** — `tests/db/concepts.test.ts`. PLAN bagian 6 mewajibkan tes per tabel.
6. **Hasil `count(*)` dibaca dengan cast tanpa Zod** — `src/lib/concepts/store.ts:225`.

### LOW

- Mengeluarkan rekaman dari Private Brain tidak langsung membersihkan konsep dan tautannya sampai penyusunan berikut
  (`src/app/api/brains/[id]/recordings/[recordingId]/route.ts:41-44`).
- `pruneOrphanConcepts` tidak dibatasi per brain (`src/lib/concepts/store.ts:232`).
- Brain kosong tidak memangkas konsep lama; `logUsage` konfirmasi tercatat ulang tiap retry (`brain.ts:44,56`).
- Ringkasan Main Brain ikut masuk prompt summary versi brain; perlu ditinjau sebelum Collective Brain (Fase 3)
  (`brain.ts:~133`). `loadBrainFocus` menerima tipe `collective` (`brain-recording.ts:35`).
- Spinner versi brain tetap "Menyusun…" setelah batas 35 menit (`brain-version-panel.tsx:49-52`).
- Sentinel Wake Lock lama tidak dilepas sebelum meminta yang baru (`recorder.tsx:73-86`).
- Wadah `role="status"` "Tersimpan." dirender dinamis (`summary-prefs-panel.tsx:93-97`).
- Key ganda di peta rekaman bila AI mengeluarkan nama konsep yang sama (`concept-map.tsx:166-172`); perhitungan peta
  tanpa `useMemo`.
- Cast `as` pada `response.json()` di komponen klien; pemisah `"|"` untuk pasangan id; embedding berurutan.

## Langkah berikutnya

1. Perbaiki HIGH (pencarian tetangga terdekat per brain) dan tambahkan tes dengan banyak brain berisi embedding.
2. Pertimbangkan MEDIUM 1–5 pada putaran yang sama, karena semuanya ada di jalur penggabungan konsep dan summary
   versi brain.
3. Jalankan release-gate ulang, lalu uji lima rekaman bertopik sama untuk menutup Fase 2 dan merge ke `main`.
