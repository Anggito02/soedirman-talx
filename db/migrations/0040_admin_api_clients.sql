CREATE TABLE "admin_roles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"permissions" text[] DEFAULT '{}'::text[] NOT NULL,
	"granted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_roles_level_valid" CHECK (level in ('superadmin', 'admin')),
	CONSTRAINT "admin_roles_permissions_valid" CHECK (permissions <@ array['apps', 'users']::text[])
);
--> statement-breakpoint
ALTER TABLE "admin_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "api_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"client_type" text DEFAULT 'confidential' NOT NULL,
	"redirect_uris" text[] DEFAULT '{}'::text[] NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"secret_hash" text,
	"secret_prefix" text,
	"status" text DEFAULT 'active' NOT NULL,
	"daily_recording_limit" integer DEFAULT 50 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_clients_type_valid" CHECK (client_type in ('confidential', 'public')),
	CONSTRAINT "api_clients_status_valid" CHECK (status in ('active', 'disabled')),
	CONSTRAINT "api_clients_scopes_valid" CHECK (scopes <@ array['recordings:write', 'recordings:read']::text[]),
	CONSTRAINT "api_clients_limit_valid" CHECK (daily_recording_limit between 0 and 10000),
	CONSTRAINT "api_clients_name_valid" CHECK (length(name) between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "api_clients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "admin_roles" ADD CONSTRAINT "admin_roles_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_clients" ADD CONSTRAINT "api_clients_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Pemeriksa izin admin untuk kebijakan tabel lain (docs/PLAN.md bagian 41). SECURITY DEFINER supaya membaca
-- admin_roles tanpa bergantung pada kebijakan tabel itu.
CREATE OR REPLACE FUNCTION public.admin_can(perm text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_roles r
    WHERE r.user_id = pg_catalog.current_setting('app.user_id', true)
      AND (r.level = 'superadmin' OR (perm <> 'superadmin' AND perm = ANY (r.permissions)))
  )
$$;--> statement-breakpoint
-- Menyetel identitas transaksi dan menolak akun yang dinonaktifkan admin. Dipanggil `readAsUser` dan `withUser`
-- menggantikan set_config langsung, jadi akun nonaktif tertutup tanpa kueri tambahan.
CREATE OR REPLACE FUNCTION public.set_app_user(uid text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_catalog.set_config('app.user_id', uid, true);
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = uid AND p.disabled_at IS NOT NULL) THEN
    RAISE EXCEPTION 'akun dinonaktifkan' USING ERRCODE = 'UA403';
  END IF;
END
$$;--> statement-breakpoint
-- Daftar pengguna untuk admin: nama, email, dan angka pemakaian saja, tanpa isi rekaman.
CREATE OR REPLACE FUNCTION public.admin_users(q text, lim integer, off integer)
RETURNS TABLE (
  id text, name text, email text, created_at timestamptz, disabled_at timestamptz, admin_level text,
  recordings_today integer, ai_requests_today integer, recordings_total bigint, last_recording_at timestamptz,
  total_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT public.admin_can('users') THEN
    RAISE EXCEPTION 'bukan admin' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH matched AS (
    SELECT p.id, p.name, u.email, p.created_at, p.disabled_at
    FROM public.profiles p
    LEFT JOIN neon_auth."user" u ON u.id::text = p.id
    WHERE q IS NULL OR q = ''
       OR p.name ILIKE '%' || q || '%' OR u.email ILIKE '%' || q || '%'
  )
  SELECT m.id, m.name, m.email, m.created_at, m.disabled_at, r.level,
         COALESCE(d.recordings, 0), COALESCE(d.ai_requests, 0),
         (SELECT count(*) FROM public.recordings x WHERE x.owner_id = m.id),
         (SELECT max(x.created_at) FROM public.recordings x WHERE x.owner_id = m.id),
         count(*) OVER ()
  FROM matched m
  LEFT JOIN public.admin_roles r ON r.user_id = m.id
  LEFT JOIN public.daily_usage d ON d.owner_id = m.id AND d.day = (now() AT TIME ZONE 'Asia/Jakarta')::date
  ORDER BY m.created_at DESC
  LIMIT LEAST(GREATEST(lim, 1), 100) OFFSET GREATEST(off, 0);
END
$$;--> statement-breakpoint
-- Menonaktifkan atau mengaktifkan akun. Tidak untuk diri sendiri dan tidak untuk superadmin; admin lain hanya bisa
-- dinonaktifkan oleh superadmin.
CREATE OR REPLACE FUNCTION public.admin_set_user_disabled(target text, disabled boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  target_level text;
BEGIN
  IF NOT public.admin_can('users') THEN
    RAISE EXCEPTION 'bukan admin' USING ERRCODE = '42501';
  END IF;
  IF target = pg_catalog.current_setting('app.user_id', true) THEN
    RAISE EXCEPTION 'tidak untuk diri sendiri' USING ERRCODE = 'UA409';
  END IF;
  SELECT r.level INTO target_level FROM public.admin_roles r WHERE r.user_id = target;
  IF target_level = 'superadmin' OR (target_level = 'admin' AND NOT public.admin_can('superadmin')) THEN
    RAISE EXCEPTION 'tidak boleh' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles SET disabled_at = CASE WHEN disabled THEN COALESCE(disabled_at, now()) ELSE NULL END
  WHERE id = target;
  RETURN FOUND;
END
$$;--> statement-breakpoint
-- Daftar admin, khusus superadmin.
CREATE OR REPLACE FUNCTION public.admin_list_admins()
RETURNS TABLE (user_id text, name text, email text, level text, permissions text[], created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT public.admin_can('superadmin') THEN
    RAISE EXCEPTION 'bukan superadmin' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT r.user_id, p.name, u.email, r.level, r.permissions, r.created_at
  FROM public.admin_roles r
  JOIN public.profiles p ON p.id = r.user_id
  LEFT JOIN neon_auth."user" u ON u.id::text = r.user_id
  ORDER BY r.level DESC, r.created_at;
END
$$;--> statement-breakpoint
-- Mengangkat atau mengubah izin admin lewat email. Pengguna harus sudah pernah masuk (punya profil). Superadmin tidak
-- bisa diturunkan lewat fungsi ini.
CREATE OR REPLACE FUNCTION public.admin_grant(target_email text, perms text[]) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  target text;
BEGIN
  IF NOT public.admin_can('superadmin') THEN
    RAISE EXCEPTION 'bukan superadmin' USING ERRCODE = '42501';
  END IF;
  SELECT p.id INTO target
  FROM neon_auth."user" u JOIN public.profiles p ON p.id = u.id::text
  WHERE lower(u.email) = lower(trim(target_email));
  IF target IS NULL THEN
    RAISE EXCEPTION 'pengguna tidak ditemukan' USING ERRCODE = 'UA404';
  END IF;
  IF EXISTS (SELECT 1 FROM public.admin_roles r WHERE r.user_id = target AND r.level = 'superadmin') THEN
    RAISE EXCEPTION 'superadmin' USING ERRCODE = 'UA409';
  END IF;
  INSERT INTO public.admin_roles (user_id, level, permissions, granted_by)
  VALUES (target, 'admin', perms, pg_catalog.current_setting('app.user_id', true))
  ON CONFLICT (user_id) DO UPDATE SET permissions = EXCLUDED.permissions, granted_by = EXCLUDED.granted_by,
                                      updated_at = now();
  RETURN target;
END
$$;--> statement-breakpoint
-- Mencabut peran admin. Superadmin tidak bisa dicabut lewat fungsi ini.
CREATE OR REPLACE FUNCTION public.admin_revoke(target text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT public.admin_can('superadmin') THEN
    RAISE EXCEPTION 'bukan superadmin' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.admin_roles r WHERE r.user_id = target AND r.level = 'admin';
  RETURN FOUND;
END
$$;--> statement-breakpoint
CREATE POLICY "admin_roles_self_read" ON "admin_roles" AS PERMISSIVE FOR SELECT TO public USING (user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "api_clients_admin" ON "api_clients" AS PERMISSIVE FOR ALL TO public USING (admin_can('apps')) WITH CHECK (admin_can('apps'));--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_can(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.set_app_user(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_users(text, integer, integer) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_set_user_disabled(text, boolean) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_list_admins() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_grant(text, text[]) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.admin_revoke(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_can(text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.set_app_user(text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_users(text, integer, integer) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_set_user_disabled(text, boolean) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_list_admins() TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_grant(text, text[]) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.admin_revoke(text) TO app_user;--> statement-breakpoint
-- admin_roles hanya dibaca aplikasi; perubahan lewat admin_grant dan admin_revoke.
REVOKE INSERT, UPDATE, DELETE ON public.admin_roles FROM app_user;--> statement-breakpoint
GRANT SELECT ON public.admin_roles TO app_user;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_clients TO app_user;
