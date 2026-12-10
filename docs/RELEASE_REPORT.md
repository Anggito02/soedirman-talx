# Release Report — Soedirman-Talx

- **Tanggal:** 10 Desember 2026
- **Cakupan:** bagian 37, model teks DeepSeek `deepseek-chat` dengan cadangan Workers AI (`docs/PLAN.md` bagian 37),
  commit `09bf346` di branch `fase-1`.
- **Release-gate sebelumnya:** bagian 36 (`77d9238`): GO dengan catatan, di produksi. MEDIUM tanda `asli` masih
  menunggu (ditunda pemilik 10 Desember 2026).

## Vonis: GO dengan catatan

Tahap 1 lulus. Tidak ada CRITICAL atau HIGH di kode. Release-gate pertama menemukan 4 MEDIUM dan 4 LOW. **Atas izin
pemilik, keempat MEDIUM sudah diperbaiki** (lihat "Perbaikan MEDIUM"), dan review ulang menyatakan semuanya tertutup.
Yang tersisa LOW. Audit dependency kini menemukan 1 critical dan 5 high di alat pengembangan
(bukan dari perubahan ini, lihat di bawah).

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 310 tes |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 16 berkas, 139 tes |
| `npx playwright test` | Lulus: 14 tes |
| `npm audit --omit=dev` | 14 moderate, 5 high, 1 critical (sebelumnya 13 moderate). Lihat "Audit dependency" |
| File rahasia ter-track git | Tidak ada; yang ter-track hanya `.env.example` |
| Uji panggilan DeepSeek sungguhan | Lulus: instruksi ekstraksi asli dengan transkrip rapat buatan, balasan lolos Zod |

### Audit dependency

Advisori baru, bukan dari bagian 37 (`package.json` dan `package-lock.json` tidak berubah). Semuanya alat
pengembangan yang tercatat di `dependencies`, bukan kode yang ikut dalam bundel Worker:
- `cross-spawn` 7.0.x (critical, transitif): injeksi perintah di Windows saat menjalankan berkas batch. Berisiko di
  laptop pengembang, bukan di produksi.
- `cf` CLI, `@cloudflare/vite-plugin`, `miniflare`, `@cloudflare/runtime-types`, `ws` (high): DoS memori di `ws`
  lewat server pengembangan lokal. Perbaikannya `cf` 1.0.0 dan `@cloudflare/vite-plugin` 2.0.1.

Saran: tugas terpisah untuk memperbarui alat itu (perlu izin pemilik, dan perlu dicek ulang `npm run dev` serta
build).

## Tahap 2 — Review

React dan database tidak direview karena tidak ada berkas `.tsx`, migrasi, atau kueri yang berubah.

| Reviewer | Vonis |
|---|---|
| code-reviewer | 1 MEDIUM, 2 LOW |
| security-reviewer | AMAN dari CRITICAL/HIGH/MEDIUM; 2 LOW (log) |
| typescript-reviewer | 2 MEDIUM, 3 LOW |
| performance-optimizer | 2 MEDIUM, 1 LOW |

Temuan duplikat sudah disatukan di bawah. Klaim typescript-reviewer bahwa `DEEPSEEK_API_KEY` tidak ada di tipe `Env`
keliru: tipe `Env` diturunkan dari `cloudflare.config.ts` dan sudah memuatnya (dicek dengan `tsc`).

## Perbaikan MEDIUM (10 Desember 2026, atas izin pemilik)

| MEDIUM | Perbaikan | Status review ulang |
|---|---|---|
| 1. Batas waktu bertumpuk | DeepSeek 120 detik; langkah "summary" dan "sesuaikan" memakai batas 30 menit | Tertutup |
| 2. Konfirmasi konsep dan batas 50 | `MAX_CONFIRM_GROUPS = 8` (160 pasangan); selebihnya dianggap berbeda | Tertutup |
| 3. Galat baca balasan tidak diulang | Pembacaan isi balasan di blok jaringan (bisa diulang); log tanpa isi balasan | Tertutup |
| 4. Cadangan saat kunci/saldo bermasalah | `DeepSeekAccountError` (401/402) mematikan DeepSeek untuk sisa instance; bila cadangan juga gagal, pengguna melihat "Layanan AI sedang tidak tersedia…" | Tertutup |

Pemeriksaan setelah perbaikan: `npm run check` lulus (313 tes, termasuk tes baru untuk jaringan putus, isi balasan
rusak, 401/402, dan penonaktifan DeepSeek), `npm run build` lulus, tes database `concepts.test.ts` lulus (7 tes), dan
satu panggilan DeepSeek sungguhan lewat `textGenerator` (data buatan) lulus. Batas `MAX_CONFIRM_GROUPS` belum punya tes
sendiri (butuh lebih dari 160 konsep di database).

Review ulang (code-reviewer) mencatat 2 LOW: indentasi komentar di `brain.ts` (sudah dirapikan), dan bila DeepSeek
401/402 lalu jatah Workers AI juga habis, pengguna melihat pesan "Layanan AI sedang tidak tersedia", bukan pesan
jatah (sesuai rancangan). Pemetaan pesan itu hanya di alur rekaman; alur brain dan rekap memakai pesan umum seperti
sebelumnya.

### MEDIUM dari release-gate pertama (sudah diperbaiki)

1. **Batas waktu bertumpuk melebihi batas langkah Workflow** (`src/lib/ai/deepseek.ts`, `fallback.ts`;
   `workflow.ts` `AI_STEP` 10 menit).
   - Dampak: satu panggilan terburuk 240 detik DeepSeek ditambah 240 detik cadangan Workers AI. Langkah "summary"
     memanggil 2–4 kali, sehingga bisa melewati 10 menit bila DeepSeek lambat atau menggantung. Langkah lalu
     diulang dari awal, dan pemakaian tercatat ganda.
   - Saran: batas waktu DeepSeek sekitar 90–120 detik, atau langkah summary memakai batas waktu yang lebih panjang.
2. **Konfirmasi penyatuan konsep brain kini memakan jatah 50 permintaan keluar** (`src/lib/concepts/store.ts`
   `mergeBrainConcepts`, dipanggil `brain.ts` "gabung-konsep").
   - Dampak: pasangan konsep yang ragu dikirim per 20 pasang, semuanya serentak. Dulu panggilan Workers AI tidak
     dihitung dalam batas 50 (bagian 26); fetch DeepSeek dihitung. Brain dengan banyak rekaman (sekitar 400
     pasangan ragu) bisa melewati 50 permintaan dalam satu langkah, dan 20 panggilan serentak bisa memicu batas
     laju DeepSeek (429).
   - Saran: batasi jumlah kelompok konfirmasi per langkah (mis. 8), sisanya dianggap berbeda sesuai aturan "bila
     ragu, anggap berbeda".
3. **Galat saat membaca isi balasan DeepSeek dianggap tidak bisa diulang** (`src/lib/ai/deepseek.ts`).
   - Dampak: bila koneksi putus atau batas waktu habis saat isi balasan dibaca, galatnya dicap "keluaran tidak
     sesuai". Saran koneksi dan konfirmasi konsep lalu menganggapnya "tidak terkait", dan langkah tidak diulang.
     Cadangan Workers AI tetap dicoba, jadi dampaknya kecil.
   - Saran: pisahkan pembacaan isi balasan (galat jaringan, bisa diulang) dari galat bentuk/Zod.
4. **Cadangan selalu mencoba DeepSeek dulu walau kunci salah atau saldo habis** (`src/lib/ai/fallback.ts`).
   - Dampak: saat 401/402, setiap panggilan tetap ke DeepSeek dulu, lalu ke Workers AI. Permintaan keluar menjadi
     dua per panggilan, jatah Workers AI terpakai tanpa disadari, dan bila jatah itu ikut habis pengguna melihat
     "Jatah AI harian sudah habis", padahal penyebab awalnya saldo DeepSeek. Cadangan itu sendiri adalah keputusan
     pemilik (bagian 37).
   - Saran: setelah 401/402, lewati DeepSeek untuk sisa instance itu, dan beri catatan log khusus "saldo DeepSeek
     habis" supaya mudah dipantau.

### LOW

1. **Log galat bisa memuat potongan isi balasan model** (`deepseek.ts`). **Ikut diperbaiki bersama MEDIUM 3:** log kini
   hanya nama galat, kode Zod, status, dan jenis galat.
2. **Cast `env.AI`**: `TextAiEnv.AI` bertipe `unknown` lalu di-cast ke `AiRunner`; pemanggil lain masih memakai
   cast ganda.
3. **Celah tes**: belum ada tes untuk fetch yang melempar, galat saat membaca isi balasan, balasan kosong atau
   terpotong (`finish_reason: "length"`), dan utama serta cadangan sama-sama gagal.
4. **Alias sisa refaktor** `const generator = text;` di `brain.ts`. **Ikut dirapikan.**

### Diverifikasi aman

- `DEEPSEEK_API_KEY` hanya di server, hanya di header `Authorization`, tidak masuk log maupun pesan galat.
- Instruksi AI (`prompts.ts`) tidak berubah; transkrip tetap data; keluaran tetap divalidasi Zod.
- Tidak ada perubahan hak akses, RLS, rute, atau pemisahan brain; saran koneksi tetap memakai ekstraksi netral.
- Catatan pemakaian memakai model yang benar-benar menjawab. Tanpa secret, aplikasi tetap memakai Workers AI.
- Jumlah panggilan AI per rekaman tidak bertambah; ekstraksi dan pembicara per hop tetap jauh di bawah 50.

## Langkah berikutnya

1. ~~Pemilik memutuskan 4 MEDIUM~~: sudah diperbaiki atas izin pemilik.
2. Pemilik mengisi secret `DEEPSEEK_API_KEY` di Cloudflare (`npx wrangler secret put DEEPSEEK_API_KEY`).
3. Merge `fase-1` ke `main` atas izin pemilik.
4. Tugas terpisah: perbarui alat pengembangan untuk advisori `cross-spawn`, `cf`, dan `@cloudflare/vite-plugin`.
