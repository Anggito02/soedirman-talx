-- Summary lewat tombol (docs/PLAN.md bagian 29). Hanya menambah, jadi aman untuk kode lama yang sedang berjalan:
-- - status 'transcribed' hanya ditulis kode baru;
-- - rekaman yang sudah ada, dan rekaman dari kode lama sebelum deploy, mendapat summary_requested_at = now(), jadi
--   tetap disusun summary-nya seperti sekarang. Bawaan now() dihapus dengan migrasi berikutnya setelah deploy.
ALTER TYPE "public"."recording_status" ADD VALUE 'transcribed';--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "auto_summary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "recordings" ADD COLUMN "summary_requested_at" timestamp with time zone DEFAULT now();