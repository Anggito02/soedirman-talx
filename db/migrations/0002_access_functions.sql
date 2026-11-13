-- Fungsi pemeriksa keanggotaan untuk kebijakan Row Level Security.
-- SECURITY DEFINER: berjalan sebagai pemilik sehingga membaca workspace_members tanpa
-- memicu kebijakan tabel itu lagi (mencegah kebijakan saling memanggil tanpa henti).
-- Hanya mengembalikan benar/salah untuk pengguna yang sedang aktif.
CREATE OR REPLACE FUNCTION is_workspace_member(ws uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM workspace_members m
    WHERE m.workspace_id = ws AND m.user_id = current_setting('app.user_id', true)
  )
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION is_workspace_admin(ws uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM workspace_members m
    WHERE m.workspace_id = ws AND m.user_id = current_setting('app.user_id', true) AND m.role = 'admin'
  )
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION is_workspace_member(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION is_workspace_admin(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION is_workspace_member(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION is_workspace_admin(uuid) TO app_user;--> statement-breakpoint
-- Tabel baru tidak lagi otomatis bisa ditulis aplikasi: tiap migrasi tabel memberi GRANT sendiri.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM app_user;
