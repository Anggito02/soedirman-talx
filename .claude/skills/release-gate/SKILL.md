---
name: release-gate
description: Pemeriksaan multi-agent "siap rilis?" untuk Record to Summary — dari kesehatan build & tes sampai review kode dan keamanan — lalu memberi vonis GO / NO-GO di docs/RELEASE_REPORT.md. Pakai sebelum push ke branch utama/deploy, di akhir setiap fase, atau saat user minta "cek siap rilis", "audit keamanan", "release gate".
---

# Release Gate — Record to Summary

Tiga tahap berurutan. Tahap 2 memakai subagent **paralel** (satu pesan, banyak panggilan Agent) agar cepat
dan konteks utama tetap ringan.

## Aturan untuk SEMUA tahap & subagent

- **Jangan pernah** membuka, mencetak, atau mengutip file rahasia (`.env*`, kunci API, data pribadi). Cukup pastikan semuanya
  ada di `.gitignore` dan tidak ter-track git.
- Gunakan knowledge graph lebih dulu (bila `graphify-out/graph.json` ada): `graphify query "<pertanyaan>"`,
  `graphify explain "<konsep>"`, atau `graphify path "<A>" "<B>"` sebelum grep/membaca file mentah.
- Subagent tahap 2 **hanya membaca & melapor** — tidak mengedit file, tidak menginstal paket global,
  tidak menjalankan perintah yang mengubah database atau git.
- Acuan proyek: `CLAUDE.md` dan `docs/PLAN.md` (terutama bagian 6 hak akses, 8 alur pemrosesan, 12 keamanan).
- Folder di tabel Tahap 2 mengikuti struktur rencana di `docs/PLAN.md` bagian 15. Folder yang belum ada
  di fase berjalan dilewati dan disebut "belum ada" di laporan.

## Tahap 1 — Kesehatan build (jalankan sendiri, bukan subagent)

- `npm run check` (cek tipe, lint, tes unit), lalu `npm run build`. Skrip ini dibuat di Fase 0; kalau belum
  ada, catat sebagai kegagalan tahap 1.
- Tes hak akses database: `npm run test:db` (butuh DATABASE_URL di `.env.local`) — wajib lulus.
- Tes alur utama `npx playwright test` — sejak Fase 1.
- Audit dependency produksi (mis. `npm audit --omit=dev`) — catat high/critical.
- `git ls-files` tidak boleh memuat file rahasia.

Kegagalan di tahap 1 = **NO-GO** otomatis, tapi tetap lanjutkan tahap 2 agar laporan lengkap.

## Tahap 2 — Review paralel

Kirim dalam **satu pesan** satu panggilan Agent untuk tiap baris di bawah. Setiap prompt wajib memuat:
ringkasan proyek, aturan di atas, cakupan file, dan format keluaran.

| subagent_type | Cakupan | Fokus khusus proyek ini |
|---|---|---|
| `code-reviewer` | `src/` (utamakan `src/lib/pipeline/`, `src/lib/ai/`) | Tiap tahap pemrosesan aman diulang; kegagalan penyedia AI ditangani; tidak ada panggilan SDK penyedia di luar `src/lib/ai/`; keluaran AI divalidasi Zod sebelum disimpan |
| `security-reviewer` | `src/app/api/`, `src/lib/auth/`, `src/lib/ai/`, `db/migrations/` | Kedelapan aturan hak akses di `docs/PLAN.md` bagian 6; isi private brain dan Main Brain tidak bocor ke collective brain atau saran koneksi; kunci API hanya di server; transkrip diperlakukan sebagai data tidak tepercaya (prompt injection); batas jenis dan ukuran unggahan (pemeriksaan isi file, nama file pengguna tidak dipakai sebagai lokasi, tautan unggah satu file satu pengguna); tautan R2 bertanda tangan berumur pendek; binding dan rahasia Cloudflare tidak tercetak di log |
| `performance-optimizer` | `src/lib/pipeline/`, `src/lib/audio/`, `src/components/graph/` | Rekaman 3 jam: transkripsi paralel, tidak memuat seluruh audio ke memori; jumlah panggilan AI per rekaman; kueri pgvector berindeks; peta dengan ratusan konsep tetap lancar di HP |
| `typescript-reviewer` | `src/` | Mode strict tanpa `any`; tipe hasil AI diturunkan dari skema Zod; tipe database diturunkan dari skema Drizzle |
| `react-reviewer` | `src/app/`, `src/components/` | Perekam: pembersihan MediaRecorder, Wake Lock, dan penyangga IndexedDB saat komponen dilepas; batas server/client component (tidak ada rahasia di client); status pemrosesan diperbarui tanpa muat ulang |
| `database-reviewer` | `db/migrations/`, `tests/db/`, `src/lib/db/` | Setiap tabel punya Row Level Security dan tesnya; semua kueri lewat pembungkus beridentitas (`app.user_id`), tidak ada kueri pengguna di luar `withUser` atau `readAsUser` (keduanya berpindah ke peran `app_user`); hapus rekaman menghapus semua turunannya; satu Main Brain per pengguna; indeks untuk kueri per brain dan embedding |

**Format keluaran wajib tiap subagent** (maksimal ~40 baris):

```
## <nama agent>
VONIS: AMAN | ADA TEMUAN
- [CRITICAL|HIGH|MEDIUM|LOW] <judul> — <file>:<baris>
  Dampak: <1 kalimat skenario nyata>
  Saran: <1–2 kalimat perbaikan>
```

Hanya laporkan temuan yang sudah diverifikasi di kode (bukan dugaan generik dari checklist).

## Tahap 3 — Vonis & laporan

1. Gabungkan hasil tahap 1 & 2; satukan temuan duplikat.
2. Vonis: **NO-GO** jika tahap 1 gagal atau ada CRITICAL/HIGH; **GO dengan catatan** jika hanya MEDIUM/LOW;
   **GO** jika bersih.
3. Tulis `docs/RELEASE_REPORT.md` (timpa versi lama): tanggal, commit, vonis, hasil tahap 1, temuan per
   tingkat keparahan, dan "Langkah berikutnya".
4. (Tidak ada Kantor Agent — lewati.)
5. Laporkan ke user: vonis, jumlah temuan per tingkat, 3 temuan teratas, link ke laporan.
   **Jangan memperbaiki apa pun tanpa persetujuan user.**
