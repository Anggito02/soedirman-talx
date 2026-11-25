-- Cari judul rekaman (docs/PLAN.md bagian 32): indeks trigram supaya `title ilike '%kata%'` tidak membaca seluruh
-- tabel. Hanya menambah; kode lama tidak terpengaruh.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "recordings_title_trgm_idx" ON "recordings" USING gin ("title" gin_trgm_ops);
