# Panduan membaca dan mengubah kode

## 1. Urutan membaca untuk orang baru

1. [FSD.md](FSD.md) bagian 1 sampai 6, supaya tahu apa yang dilakukan aplikasi.
2. [ARSITEKTUR.md](ARSITEKTUR.md) bagian 1 dan 2, untuk lapisan kodenya.
3. `src/lib/db/client.ts`: cara semua data dibaca dan ditulis.
4. `src/lib/api/route.ts`, lalu satu rute pendek, misalnya `src/app/api/recordings/[id]/finish/route.ts`.
5. `src/lib/pipeline/chain.ts` dan `workflow.ts`: inti pemrosesan rekaman.
6. [ALUR.md](ALUR.md) untuk alur yang sedang dikerjakan.

## 2. Mencari kode

| Ingin mengubah | Buka |
|---|---|
| Instruksi ke AI | `src/lib/pipeline/prompts.ts` (wajib jalankan `npm run eval`) |
| Bentuk keluaran AI | `src/lib/pipeline/schemas.ts` |
| Model atau penyedia AI | `src/lib/ai/`, lalu perbarui [PEMAKAIAN-AI.md](PEMAKAIAN-AI.md) |
| Satu tahap pemrosesan | `src/lib/pipeline/stages/` |
| Urutan tahap | `src/lib/pipeline/chain.ts` |
| Batas harian | `src/lib/quota/limits.ts` |
| Batas ukuran dan durasi | `src/lib/recordings/limits.ts` |
| Hak akses | `src/lib/db/schema.ts` dan migrasi baru |
| Halaman rekaman | `src/app/(app)/rekaman/[id]/` |
| Perekam | `src/lib/recordings/capture-session.ts` (audio), `src/components/recordings/use-recorder.ts` (keadaan) |
| Tampilan summary | `src/components/recordings/summary-view.tsx` |
| Penyunting peta | `mind-map-editor.tsx`, `concept-map-editor.tsx`, `src/lib/maps/` |
| Teks bahasa Inggris | `src/lib/i18n/en.ts` |
| Warna dan tema | `src/app/globals.css` |

## 3. Kebiasaan penamaan

| Nama | Isi |
|---|---|
| `store.ts` | Kueri dan penulisan sebuah bidang, dipakai rute API |
| `queries.ts` | Pembacaan untuk halaman |
| `schemas.ts` | Skema Zod |
| `route.ts` di `src/lib/` | Pembantu untuk rute API |
| `use-*.ts` | Hook React |
| `*.test.ts` | Tes unit, di sebelah berkasnya |

Nama fungsi dan variabel berbahasa Inggris; komentar, pesan pengguna, dan dokumen berbahasa Indonesia.

## 4. Menambah fitur

```mermaid
flowchart TD
  bahas["Bahas dan tulis di PLAN.md"] --> skema{"Butuh tabel<br/>atau kolom?"}
  skema -->|"Ya"| migrasi["Skema, RLS, GRANT,<br/>migrasi, tes database"]
  skema -->|"Tidak"| bidang
  migrasi --> bidang["Aturan dan kueri di<br/>src/lib/bidang/store.ts"]
  bidang --> rute["Rute API tipis<br/>dengan userRoute"]
  rute --> ui["Komponen dan teks lewat t()"]
  ui --> kamus["Terjemahan di en.ts"]
  kamus --> tes["npm run check, test:db,<br/>uji di browser"]
  tes --> dok["Perbarui dokumen<br/>yang terpengaruh"]
```

Contoh rute API:

```ts
/** Menjelaskan apa yang dilakukan dan siapa yang boleh. */
export const PATCH = userRoute<{ id: string }>(async ({ request, params, user, db }) => {
  if (!isUuid(params.id)) return jsonError(404, "Rekaman tidak ditemukan.");
  const parsed = await parseBody(request, renameSchema);
  if (!parsed.success) return jsonError(400, "Judul tidak sah.");
  const renamed = await renameRecording(db, user.id, params.id, parsed.data.title);
  return renamed ? Response.json({ ok: true }) : jsonError(404, "Rekaman tidak ditemukan.");
});
```

## 5. Yang harus dijaga

- **Rute API tidak menyentuh database langsung.** ESLint menolak impor `drizzle-orm` dan `@/lib/db/*` di `src/app/api/`.
- **Keluaran AI divalidasi** sebelum disimpan, dan butir tanpa sumber yang sah dibuang.
- **Langkah Workflow aman diulang.** Sebuah langkah bisa berjalan lebih dari sekali, jadi tulis dengan cara menimpa atau
  memeriksa status lebih dulu.
- **Rute yang memakai AI mengambil jatah** lewat `withAiQuota`. Pakai `takeAiQuota` langsung bila AI dipanggil di
  permintaan itu juga, karena jatahnya tidak boleh kembali setelah AI terpakai.
- **Teks untuk pengguna** ditulis utuh di `t("…")`, `jsonError`, atau `UserFacingError`, supaya tes kamus menemukannya.
- **Galat untuk pengguna** memakai `UserFacingError`; galat lain hanya masuk log.
- **Setiap klik langsung terlihat ditanggapi** (PLAN bagian 42): halaman baru punya `loading.tsx` berkerangka
  (`Skeleton`, `LoadingAnnouncement`); tombol yang menunggu server menampilkan `Spinner` dan `disabled`; tautan bergaya
  tombol memakai `LinkPending`; `router.push` didahului `startNavigationProgress()`. Bilah kemajuan global menangani
  semua klik tautan biasa. Halaman yang mengalihkan dari `page.tsx` tanpa layout pelindung (`/oauth/authorize`,
  `/undangan/[token]`) tidak diberi `loading.tsx`, supaya pengalihannya tetap HTTP 307; tautan unduhan memakai
  `download`.
- **Dokumentasi ikut setiap perubahan**, dalam commit yang sama dengan kodenya: PLAN (keputusan dan bagian 0), FSD,
  API, DATABASE, ALUR, ARSITEKTUR, README, dan PEMAKAIAN-AI sesuai yang terpengaruh. Rinciannya di `CLAUDE.md`.

## 6. Tes

| Perintah | Yang diuji | Kapan |
|---|---|---|
| `npm run check` | Tipe, lint, dan tes unit | Sebelum setiap commit |
| `npm run test:db` | Hak akses dan kueri terhadap Neon | Bila menyentuh database |
| `node --env-file=.env.local scripts/bersihkan-data-uji.mjs` | Menampilkan sisa data tes database; `--hapus` untuk menghapusnya | Bila `test:db` gagal di tengah jalan (mis. koneksi putus) |
| `npm run test:e2e` | Halaman dan penolakan tamu di Chrome | Sebelum rilis |
| `npm run eval` | Mutu summary terhadap set uji | Bila instruksi atau model AI berubah |

Satu berkas tes database saja:

```powershell
node --env-file=.env.local node_modules/vitest/vitest.mjs run tests/db/quota.test.ts
```

**Sisa data tes.** Tes database membuat profil dengan id `<awalan>-<13 digit waktu>-<nama>` dan menghapusnya lagi di
`afterAll`. Bila tes terputus (sering karena koneksi ke Neon), sisanya tertinggal di database produksi. Lihat dulu
dengan `node --env-file=.env.local scripts/bersihkan-data-uji.mjs`, lalu tambahkan `--hapus` untuk menghapusnya. Skrip ini hanya menyentuh
profil berpola tes tanpa akun login (admin tes ikut dan ditandai), serta aplikasi API tes yang dibuat profil tes atau
tidak dibuat akun mana pun; ia berhenti bila ada audio atau rekap suara di R2 yang terkait (potongan palsu `uji/…` tidak
dihitung). Tes baru wajib memakai pola id yang sama supaya ikut terbersihkan.

## 7. Yang sering menjebak

- Server lokal memakai database dan jatah AI produksi. Hapus lagi data uji, dan jangan memproses rekaman tanpa perlu.
- Audio produksi tidak bisa diputar di server lokal, karena R2 lokal terpisah.
- Tugas harian (cron) tidak berjalan di server lokal.
- Tes database bisa melewati batas waktu saat koneksi ke Neon lambat. Ulangi dulu sebelum menganggapnya gagal.
- Hal lain yang perlu diketahui ada di `CLAUDE.md` bagian "Hal yang mudah menjebak".
