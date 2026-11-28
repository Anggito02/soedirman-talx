-- Summary lewat tombol (docs/PLAN.md bagian 29), langkah kedua: dijalankan setelah kode bagian 29 di-deploy. Kode baru
-- selalu mengisi summary_requested_at secara eksplisit (null bila "Buat summary otomatis" mati), jadi bawaan now()
-- dari migrasi 0029 tidak dibutuhkan lagi. Nilai rekaman yang sudah ada tidak berubah.
ALTER TABLE "recordings" ALTER COLUMN "summary_requested_at" DROP DEFAULT;
