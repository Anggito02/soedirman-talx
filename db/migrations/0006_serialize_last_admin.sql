-- Gate ulang 14 November 2026: dua admin yang turun bersamaan tidak boleh sama-sama lolos.
-- Perubahan admin per workspace kini antre lewat advisory lock sebelum jumlah admin dihitung.
CREATE OR REPLACE FUNCTION public.keep_last_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.role <> 'admin' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.role = 'admin' AND NEW.workspace_id = OLD.workspace_id THEN
    RETURN NEW;
  END IF;
  -- Bagian dari penghapusan workspace, atau penghapusan akun oleh pemilik database
  -- (peran aplikasi tidak bisa menghapus profil; lihat kebijakan profiles di migrasi berikutnya).
  IF NOT EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = OLD.workspace_id)
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.user_id) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('workspace-admins:' || OLD.workspace_id::text, 0));
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = OLD.workspace_id AND m.role = 'admin' AND m.user_id <> OLD.user_id
  ) THEN
    RAISE EXCEPTION 'workspace_last_admin: workspace harus punya minimal satu admin'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END
$$;
