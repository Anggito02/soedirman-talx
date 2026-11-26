# Release Report — Soedirman-Talx

- **Tanggal:** 26 November 2026
- **Commit yang direview:** `9efa46e` (branch `fase-1`)
- **Cakupan:** semua perubahan sejak `main` (`3b261e4..9efa46e`):
  - PLAN bagian 33: peta konsep berawan (rekaman dan brain), PageRank/Louvain/betweenness, sinyal tetangga di
    penyatuan konsep, mind map per jenis sesi (bagian khusus versi 2, rute penyusunan ulang), dan skor Novak di set uji;
  - migrasi `0028` (pencabutan link berbagi lama) dan dokumen.

## Vonis: NO-GO

- Tahap 1 lulus.
- Ada **2 temuan HIGH**, keduanya soal performa di paket gratis Cloudflare, dan sudah diverifikasi ke kode dan
  pengukuran.
- Ada 4 temuan MEDIUM dan 9 temuan LOW.
- Keamanan dan database: tidak ada temuan di atas LOW.
- Belum ada yang diperbaiki. Perbaikan menunggu persetujuan pemilik.

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 187 tes, 113 dilewati (tes DB) |
| `npm run build` | Lulus |
| `npm run test:db` (Neon) | Lulus: 13 berkas, 113 tes |
| `npx playwright test` | Lulus: 13 tes |
| `npm audit --omit=dev` | 13 moderate, tidak ada high/critical (sama dengan sebelumnya) |
| File rahasia ter-track git | Tidak ada; yang ter-track hanya `.env.example` |

## Tahap 2 — Temuan

### HIGH

1. **Penyatuan konsep brain bisa melampaui batas 50 permintaan keluar per Worker** (performance-optimizer)
   - Lokasi: `src/lib/pipeline/brain.ts:48-62`, `src/lib/concepts/store.ts` (embedding, `best`, konfirmasi).
   - Penyebab: bahan penyatuan kini ditambah konsep dari ekstraksi (potongan 2). Rekaman 3 jam bisa memberi sekitar
     430 konsep (36 bagian × 12), dibanding sekitar 10 dari peta ringkas.
   - Dampak:
     - satu batch embedding berisi 50 konsep, jadi brain dengan beberapa rekaman panjang butuh puluhan panggilan
       embedding, ditambah grup konfirmasi AI dan kueri Neon, dalam satu langkah Workflow;
     - perbandingan kosinus di JavaScript tumbuh kuadratik;
     - bila langkah ini gagal, summary brain tetap jadi, tetapi peta brain tidak diperbarui.
   - Saran:
     - kembali ke bahan peta ringkas saja, atau batasi konsep ekstraksi per rekaman (mis. 10 teratas menurut jumlah
       sumber);
     - atau pecah penyatuan menjadi beberapa langkah kecil seperti pemrosesan rekaman (PLAN bagian 26).
2. **Biaya CPU penyusunan peta berawan di setiap render halaman rekaman** (performance-optimizer)
   - Lokasi: `src/lib/recordings/recording-map.ts:71-82, 124-157`; dipanggil di `rekaman/[id]/page.tsx` dan
     `share/store.ts`.
   - Penyebab:
     - sumber konsep dan hubungan peta ringkas dicari di semua segmen transkrip;
     - nama konsep dinormalkan ulang di setiap perbandingan.
   - Dampak:
     - uji pada data nyata mengukur 37 ms untuk rekaman 53 menit, padahal batas CPU paket gratis 10 ms per
       permintaan;
     - rekaman 3 jam (1.000+ segmen) akan jauh lebih berat, dan permintaan bisa dihentikan Cloudflare.
   - Saran:
     - normalkan nama konsep sekali;
     - hitung daftar segmen per konsep sekali, lalu irisan untuk hubungan;
     - simpan hasil peta per versi summary supaya tidak dihitung tiap render.

### MEDIUM

1. **Penyusunan ulang bagian khusus bisa menimpa isi lama dengan hasil kosong** (code-reviewer)
   - Lokasi: `src/app/api/recordings/[id]/format/route.ts:60-69`, `src/lib/pipeline/format.ts`.
   - Dampak:
     - bila keluaran AI kosong setelah dirapikan, `tugas`, `ujiDiri`, atau `tema` lama hilang;
     - hasil kosong ditandai versi 2, jadi tombol "Perbarui mind map" juga hilang.
   - Saran: bila bagian khusus lama ada dan hasil baru kosong (`isEmptyKhusus`), lepas klaim dan jangan simpan.
2. **"Lompat ke konsep" di kartu tidak menggulir ke awan yang tertutup** (react-reviewer)
   - Lokasi: `src/components/recordings/knowledge-map.tsx:406-414`.
   - Dampak: awan dibuka, tetapi gulir dan fokus terjadi sebelum kartu tampil. Pengguna papan ketik dan pembaca layar
     tidak merasakan perubahan.
   - Saran: jalankan gulir dan fokus setelah awan terbuka (effect atau `flushSync`).
3. **Geser dan cubit me-render ulang seluruh peta dan daftar kartu setiap frame** (performance-optimizer)
   - Lokasi: `src/components/recordings/knowledge-map.tsx`.
   - Dampak: untuk peta brain besar (400 konsep, 1.500 hubungan), gerakan di HP terasa tersendat.
   - Saran: pindahkan state geser/zoom ke kanvas, dan memo daftar kartu serta pengelompokan hubungan.
4. **Tata letak `relax` tanpa batas ukuran awan** (performance-optimizer)
   - Lokasi: `src/lib/recordings/concept-layout.ts:185-325`, `src/lib/recordings/cloud-layout.ts`.
   - Dampak:
     - awan sangat besar (ratusan konsep) bisa butuh beberapa detik di HP;
     - "Buka semua awan" menghitung ulang semua awan.
   - Saran: simpan hasil tata letak per awan, dan kurangi iterasi untuk awan besar.

### LOW

1. **Jalur anggota Collective Brain untuk `listExtractions` belum dites** (database-reviewer;
   `tests/db/paging.test.ts`).
2. **Bacaan relasi tersimpan di `mergeBrainConcepts` tanpa batas** (database-reviewer;
   `src/lib/concepts/store.ts`). Belum terasa pada skala sekarang.
3. **Bagian khusus kosong versi 2 tidak bisa dicoba ulang** (code-reviewer; `src/lib/pipeline/format.ts`). Satu
   perbaikan dengan MEDIUM 1.
4. **State peta tidak disetel ulang saat prop `map` berganti** (react-reviewer; `knowledge-map.tsx`). Contoh: setelah
   "Perbarui mind map" atau ganti versi brain.
5. **Judul awan "Lain-lain" ditulis literal di salinan link** (typescript-reviewer; `src/lib/share/store.ts:78`).
   Tidak diterjemahkan untuk penonton berbahasa Inggris.
6. **Pencarian kunci konsep tidak konsisten di tata letak awan** (typescript-reviewer;
   `src/lib/recordings/cloud-layout.ts:112,123`). Simpul bisa ganda atau hilang bila dua nama menjadi kunci sama.
7. **Rujukan nomor dari AI memakai `z.coerce.number()`** (typescript-reviewer; `src/lib/pipeline/schemas.ts`). Satu
   rujukan rusak (`null` → 0) menggagalkan seluruh keluaran.
8. **Peta brain disusun ulang di setiap render halaman brain** (performance-optimizer;
   `src/lib/concepts/brain-map.ts`). Hubungan juga tidak disaring ke 400 konsep terpilih di SQL.
9. **Satu kueri Neon tambahan per render halaman rekaman** (performance-optimizer; `listExtractions`). Tidak
   berarti bila hanya satu kueri, dan teratasi bila hasil peta disimpan.

### Diverifikasi aman

- **Keamanan:** tidak ada temuan.
  - Salinan link berbagi menyamarkan semua teks peta, dan kunci konsep netral (`k0, k1, …`).
  - `listExtractions`, `loadExtractionsOf`, dan `getBrainGraph` berjalan lewat RLS.
  - Rute penyusunan ulang hanya untuk pemilik, dengan klaim atomik. Setelah berhasil, panggilan berikutnya mendapat
    409 tanpa memanggil AI.
  - Instruksi AI tetap memperlakukan transkrip sebagai data.
  - Migrasi `0028` hanya mencabut akses dan idempoten.
- **Database:**
  - tidak ada tabel baru;
  - klaim dan simpan bagian khusus atomik;
  - indeks yang ada mencakup kueri baru;
  - tes orang luar ada.
- **Kode:**
  - Louvain, PageRank, dan betweenness konvergen dan aman untuk graf kosong atau terputus;
  - rujukan nomor di luar jangkauan disaring;
  - keluaran AI divalidasi Zod;
  - tidak ada panggilan SDK penyedia di luar `src/lib/ai/`.
- **TypeScript:** tidak ada `any` atau cast tak aman; link lama tetap terbaca.
- **React:**
  - tidak ada hydration mismatch;
  - listener dibersihkan;
  - `<dialog>` layar penuh benar;
  - aksesibilitas tombol SVG lengkap.
- **Tidak berubah:** perekam, `src/lib/audio/`, dan `src/components/graph/`.

## Langkah berikutnya

1. Pemilik memutuskan perbaikan dua temuan HIGH dan empat MEDIUM.
2. Setelah diperbaiki: jalankan ulang tes dan uji browser, lalu release-gate lagi sebelum merge.
3. Merge ke `main` hanya setelah vonis GO atau GO dengan catatan, dan dengan izin pemilik.
