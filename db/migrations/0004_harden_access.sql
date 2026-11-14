-- Pengamanan hasil release gate 14 November 2026 (docs/RELEASE_REPORT.md).

-- HIGH 1: fungsi SECURITY DEFINER tidak boleh bisa dikelabui lewat tabel sementara.
-- Semua nama tabel ditulis lengkap dengan schema, dan pg_temp ditaruh paling akhir di search_path.
CREATE OR REPLACE FUNCTION public.is_workspace_member(ws uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = ws AND m.user_id = pg_catalog.current_setting('app.user_id', true)
  )
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.is_workspace_admin(ws uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = ws
      AND m.user_id = pg_catalog.current_setting('app.user_id', true)
      AND m.role = 'admin'
  )
$$;--> statement-breakpoint

-- Lapisan kedua: peran aplikasi sama sekali tidak bisa membuat tabel sementara.
DO $$
BEGIN
  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
END
$$;--> statement-breakpoint

-- MEDIUM 2: pembuat workspace hanya boleh mendaftarkan dirinya sebagai admin pertama, saat workspace
-- masih kosong. Fungsi ini dipakai kebijakan workspace_members_add (migrasi berikutnya).
CREATE OR REPLACE FUNCTION public.workspace_has_members(ws uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = ws)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.workspace_has_members(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.workspace_has_members(uuid) TO app_user;--> statement-breakpoint

-- MEDIUM 3: workspace tidak boleh kehilangan admin terakhirnya karena admin itu keluar atau
-- menurunkan perannya. Penghapusan berantai karena workspace atau akunnya dihapus tetap boleh.
CREATE OR REPLACE FUNCTION public.keep_last_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.role <> 'admin' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.role = 'admin' AND NEW.workspace_id = OLD.workspace_id THEN
    RETURN NEW;
  END IF;
  -- Bagian dari penghapusan workspace atau akun: baris induknya sudah tidak ada.
  IF NOT EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = OLD.workspace_id)
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.user_id) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = OLD.workspace_id AND m.role = 'admin' AND m.user_id <> OLD.user_id
  ) THEN
    RAISE EXCEPTION 'workspace_last_admin: workspace harus punya minimal satu admin'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.keep_last_admin() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER workspace_members_keep_last_admin
  BEFORE UPDATE OR DELETE ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.keep_last_admin();
