# Uji teknis 2 — Penyedia transkripsi

Tanggal: 14 November 2026. Bagian dari Fase 0 (`docs/PLAN.md` bagian 14).

## Kesimpulan

**Transkripsi memakai `@cf/openai/whisper-large-v3-turbo`.** Deepgram `nova-3` di Workers AI tidak bisa dipakai:
kode bahasa `id` (Indonesia), `jv` (Jawa), dan `su` (Sunda) semuanya ditolak dengan galat
`8007: No such model/language/tier combination found`.

Akurasi Whisper untuk bahasa Indonesia **belum diukur**, karena belum ada rekaman bahasa Indonesia. Pengukuran
dilakukan dengan rekaman asli dari tim begitu fitur unggah tersedia (Fase 1).

## Yang sudah dibuktikan

Diuji dengan rekaman 18 detik berbahasa Inggris buatan suara Windows (komputer ini tidak punya suara bahasa
Indonesia), lewat binding Workers AI dari server lokal:

| Hal | Whisper large-v3-turbo | nova-3 |
|---|---|---|
| Menerima audio yang dialirkan (`{ body: ReadableStream, contentType }`) | Ya | Ya |
| Bahasa Indonesia, Jawa, Sunda | Diterima (akurasi belum diukur) | Ditolak |
| Keluaran | Teks, segmen bercap waktu dengan `avg_logprob` dan `no_speech_prob`, cap waktu per kata | Teks, cap waktu dan keyakinan per kata |
| Hasil pada audio uji | Tepat, angka ditulis sebagai angka ("95 million", "150") | Tepat; "rupiah" menjadi "rupee" |
| Waktu proses | 2,2 detik | 0,6 detik |
| Harga | $0,0005 per menit audio | $0,0052 per menit audio |

Karena audio bisa dialirkan langsung dari R2 ke Workers AI, Worker tidak perlu mengubah audio menjadi base64.
Itu penting karena paket Workers gratis hanya memberi 10 ms CPU per langkah.

Nilai `avg_logprob` dan `no_speech_prob` per segmen dipakai untuk menandai bagian transkrip yang ragu
(`docs/PLAN.md` bagian 10).

## Yang belum

- Akurasi bahasa Indonesia dan bahasa daerah (butuh rekaman asli).
- Batas ukuran dan durasi audio per panggilan Whisper; dokumentasi tidak menyebutnya. Potongan 5 menit dipakai
  sampai batasnya diketahui.
