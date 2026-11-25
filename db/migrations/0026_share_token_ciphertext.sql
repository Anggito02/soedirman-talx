-- Link berbagi yang bisa disalin lagi (docs/PLAN.md bagian 31): token terenkripsi dengan kunci Worker. Kolom boleh
-- kosong, jadi kode lama yang sedang berjalan tetap bisa membuat link. Link tanpa isi terenkripsi dicabut dengan
-- migrasi terpisah setelah kode baru di-deploy.
ALTER TABLE "share_links" ADD COLUMN "token_ciphertext" text;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_token_ciphertext_valid" CHECK (token_ciphertext is null or token_ciphertext ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$');