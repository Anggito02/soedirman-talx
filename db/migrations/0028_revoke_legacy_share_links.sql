-- Link berbagi lama (docs/PLAN.md bagian 31): link yang dibuat sebelum token disimpan terenkripsi tidak bisa disalin
-- lagi, jadi dicabut otomatis saat fitur Kelola Link rilis. Dijalankan setelah kode baru di-deploy, supaya link yang
-- dibuat kode lama di antara dua migrasi ikut tercabut. Hanya link yang masih aktif yang diubah; link yang sudah dicabut
-- atau kedaluwarsa dibiarkan apa adanya.
UPDATE "share_links" SET "revoked_at" = now()
WHERE "token_ciphertext" IS NULL AND "revoked_at" IS NULL AND "expires_at" > now();
