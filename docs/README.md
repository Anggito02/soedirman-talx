# Dokumentasi Soedirman-Talx

## Memahami aplikasi dan kodenya

| Dokumen | Menjawab |
| --- | --- |
| [FSD.md](FSD.md) | Apa yang dilakukan aplikasi, untuk siapa, dan dengan batas apa? |
| [ARSITEKTUR.md](ARSITEKTUR.md) | Dari bagian apa saja sistem ini tersusun? |
| [ALUR.md](ALUR.md) | Apa yang terjadi di balik sebuah tombol? |
| [DATABASE.md](DATABASE.md) | Tabel apa yang ada, dan siapa yang boleh melihat isinya? |
| [API.md](API.md) | Rute apa yang tersedia? |
| [PANDUAN-KODE.md](PANDUAN-KODE.md) | Di mana kodenya, dan bagaimana mengubahnya? |
| [PEMAKAIAN-AI.md](PEMAKAIAN-AI.md) | Model AI mana yang dipakai di tahap mana? |
| [INTEGRASI-API.md](INTEGRASI-API.md) | Bagaimana aplikasi lain menghubungkan akun, merekam, dan membaca intisari lewat API? |

Orang baru sebaiknya mulai dari FSD, lalu Arsitektur, lalu Panduan kode.

## Rencana dan keputusan

| Dokumen | Isi |
| --- | --- |
| [PLAN.md](PLAN.md) | Acuan utama: rencana, keputusan pemilik, dan status terkini di bagian 0 |
| [RELEASE_REPORT.md](RELEASE_REPORT.md) | Hasil pemeriksaan siap rilis terakhir |
| [CATATAN-PEMILIK.md](CATATAN-PEMILIK.md) | Hal yang perlu diuji atau dikerjakan pemilik proyek |

## Riset dan uji teknis

| Dokumen | Isi |
| --- | --- |
| [riset-peta-pengetahuan.md](riset-peta-pengetahuan.md) | Dasar rancangan mind map dan peta konsep |
| [uji-teknis-2-transkripsi.md](uji-teknis-2-transkripsi.md) | Pilihan model transkripsi |
| [uji-teknis-3-unggah.md](uji-teknis-3-unggah.md) | Batas upload dan pemotongan di browser |
| [uji-teknis-4-summary.md](uji-teknis-4-summary.md) | Pilihan model summary |

## Merawat dokumen

- Diagram ditulis dengan Mermaid di dalam Markdown, jadi tampil langsung di GitHub.
- Perubahan fitur, batas, atau status: perbarui FSD.
- Perubahan tabel atau hak akses: perbarui DATABASE.
- Rute baru: perbarui API. Tahap pemrosesan baru: perbarui ALUR.
- Peran, halaman, atau modul baru: perbarui ARSITEKTUR dan README.
- Dokumen diperbarui dalam commit yang sama dengan kodenya, bukan menyusul.
- Bila dokumen dan kode berbeda, kode yang benar. Perbaiki dokumennya.
