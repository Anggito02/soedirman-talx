# Release Report — Soedirman-Talx

- **Tanggal:** 22 Desember 2026
- **Commit:** `f1a140d` di `fase-1`, dibandingkan dengan `f2f1298` (produksi)
- **Cakupan:** PLAN bagian 40, halaman rekaman bertab dan pengaturan tab per akun (migrasi `0039`). Transkripsi
  bergiliran sudah di produksi sejak `f2f1298`; tinjauan keamanannya ada di laporan sebelumnya
  (`git show f2f1298:docs/RELEASE_REPORT.md`).
- **Vonis:** **NO-GO** (0 CRITICAL, 2 HIGH, 6 MEDIUM baru, 9 LOW baru)

## Tahap 1 — Kesehatan build

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` (tipe, lint, unit) | Lulus: 338 tes |
| `npm run build` | Lulus |
| `npm run test:db` | 153 dari 154 lulus. Yang gagal adalah galat jaringan WebSocket ke Neon; `quota.test.ts` diulang sendiri: 7 lulus |
| `npx playwright test` | Lulus: 14 tes, saat diulang sendirian. Pada putaran pertama server tidak sempat menyala karena berjalan bersamaan dengan tes lain |
| `npm audit --omit=dev` | 0 critical, 0 high, 14 moderate (sama seperti sebelumnya) |
| `git ls-files` rahasia | Bersih (hanya `.env.example`) |

Uji browser di server lokal dengan akun pemilik, tanpa menulis data: semua tab tampil, lompatan cap waktu ke
Transkrip, tab Pembicara di lebar HP, dan halaman Pengaturan. Pemutar yang tertutup navbar (dilaporkan pemilik) sudah
diperbaiki sebelum commit.

**Belum diuji:** menyalakan atau mematikan tab lewat browser (mengubah data akun pemilik; penyimpanannya lulus di tes
database), dan berpindah versi brain di halaman bertab.

## Tahap 2 — Review

| Agent | Vonis |
|---|---|
| code-reviewer | 2 MEDIUM, 2 LOW |
| security-reviewer | AMAN |
| performance-optimizer | 2 MEDIUM, 2 LOW |
| typescript-reviewer | 2 MEDIUM, 1 LOW |
| react-reviewer | 2 HIGH, 3 MEDIUM, 3 LOW |
| database-reviewer | 2 LOW |

Temuan yang sama digabung dan diberi tingkat tertinggi yang dilaporkan. Kedua HIGH sudah dicocokkan dengan kodenya.

## Temuan

### HIGH

1. **Isi halaman kosong bila tab yang terbuka hilang** — `src/components/recordings/recording-tabs.tsx:40`
   - `VersionNav` memakai `<Link scroll={false}>`, jadi tab terpilih bertahan saat berpindah versi. Bila versi tujuan
     tidak punya tab itu (misalnya versi brain yang belum punya summary), semua panel tersembunyi. Navbar juga tidak
     bisa dicapai keyboard karena tidak ada tab yang terpilih.
   - Saran: hitung tab yang tampil saat render; bila tab terpilih tidak ada lagi, pakai tab awal yang baru.
2. **Halaman menggulir sendiri saat dibuka** — `recording-tabs.tsx:71`
   - `scrollIntoView` pada tombol tab aktif ikut berjalan saat halaman dimuat. Di HP, navbar ada di bawah layar, jadi
     pengguna terlempar melewati Inti. Pada hasil pencarian, efek ini bisa memotong gulir ke segmen yang dicari.
   - Saran: geser hanya `scrollLeft` navbar, dan jangan jalankan saat halaman dimuat.

### MEDIUM

Baru:
1. **Transkrip dikirim dua kali** (tab Transkrip dan tab Pembicara) — `recording-body.tsx:186`. Untuk rekaman 3 jam,
   perkiraannya +450 KB data halaman dan sampai +1,5 MB HTML, serta CPU server sedikit lebih tinggi (risiko galat 1102).
   Saran: ucapan pembicara dirender baru saat tab Pembicara dibuka, atau diambil dari data yang sama.
2. **Hasil pencarian tidak menampilkan transkrip bila tab Transkrip dimatikan** — `src/lib/prefs/tabs.ts:81`. Pengguna
   mendarat di Poin Kunci tanpa sorotan. Saran: tab Transkrip tetap tampil bila alamatnya membawa `?segmen=`.
3. **Satu nilai rusak di `recording_tabs` membuang semua pilihan** — `tabs.ts:64`. Pembacaan memakai skema `.strict()`,
   jadi tab yang kelak dihapus atau diganti nama mengembalikan semua sakelar ke bawaan. Saran: `.strict()` hanya untuk
   isian API; saat membaca, ambil per tab.
4. **Fokus keyboard hilang setelah cap waktu membuka Transkrip** — `recording-tabs.tsx:52`. Tombol yang diklik masuk panel
   tersembunyi. Saran: pindahkan fokus ke segmen tujuan.
5. **Koreksi transkrip tidak muncul di tab Pembicara** sampai halaman dimuat ulang —
   `src/components/recordings/segment-text.tsx:68`. Saran: muat ulang data halaman setelah koreksi tersimpan.
6. **Pembicara yang disatukan lewat nama sama bisa menampilkan kartu orang lain** — `speaker-panel.tsx:271`. Saran: cari
   kartu yang memuat label terpilih, bukan hanya label pertamanya.

Lama (dari laporan 21 Desember 2026, belum dikerjakan):
7. Satu rekaman dari browser yang dimodifikasi masih bisa melewati batas 5 jam audio.
8. Transkrip 3 jam dirender utuh, satu komponen klien per segmen.

### LOW

Baru:
1. Zona Berbahaya bisa menjadi tab yang terbuka otomatis pada rekaman yang belum punya transkrip.
2. Cabang `collapsible` di `transcript-section.tsx` tidak dipakai lagi (kode mati).
3. Link pilihan versi membuang `?bagian=`, jadi muat ulang kembali ke Poin Kunci.
4. Semua sakelar di Pengaturan dinonaktifkan saat satu sedang disimpan, sehingga fokus keyboard bisa hilang.
5. Balasan sukses yang tidak bisa dibaca dianggap tersimpan tanpa pesan galat — `recording-tab-settings.tsx:40`.
6. Daftar Konsep sebagai komponen server menambah ~0,4–0,8 MB data halaman untuk ~415 konsep.
7. Pencarian hubungan per konsep O(konsep × hubungan) di server — `concept-list.tsx:96`.
8. Sesama anggota Collective Brain bisa membaca kolom `recording_tabs` di tingkat database (sama seperti `locale`). Tidak
   ada rute yang memaparkannya, dan isinya hanya pilihan tampilan.
9. Tes database belum mencakup sesama anggota brain untuk kolom ini.

Temuan LOW lama tetap tercatat di `git show f2f1298:docs/RELEASE_REPORT.md`.

## Langkah berikutnya

1. Pemilik memutuskan perbaikan: minimal kedua HIGH, lalu release-gate ulang untuk berkas yang diubah.
2. Saran tambahan: MEDIUM 1 sampai 6 kecil dan semuanya di berkas bagian 40, jadi bisa diperbaiki sekaligus.
3. Setelah GO dan izin pemilik, merge ke `main`.
