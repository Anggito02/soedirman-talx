CREATE TABLE "oauth_codes" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"client_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"scopes" text[] NOT NULL,
	"code_challenge" text NOT NULL,
	"family_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "oauth_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "oauth_grants" (
	"user_id" text NOT NULL,
	"client_id" uuid NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_grants_user_id_client_id_pk" PRIMARY KEY("user_id","client_id")
);
--> statement-breakpoint
ALTER TABLE "oauth_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "oauth_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"client_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"scopes" text[] NOT NULL,
	"family_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_tokens_kind_valid" CHECK (kind in ('access', 'refresh'))
);
--> statement-breakpoint
ALTER TABLE "oauth_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_client_id_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."api_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_client_id_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."api_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_client_id_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."api_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oauth_codes_expires_idx" ON "oauth_codes" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "oauth_grants_client_idx" ON "oauth_grants" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_tokens_family_idx" ON "oauth_tokens" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "oauth_tokens_user_client_idx" ON "oauth_tokens" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE POLICY "oauth_grants_self_read" ON "oauth_grants" AS PERMISSIVE FOR SELECT TO public USING (user_id = current_setting('app.user_id', true));--> statement-breakpoint
-- OAuth (docs/PLAN.md bagian 41.2). Kode dan token tidak bisa dibaca atau ditulis aplikasi langsung; semuanya lewat
-- fungsi di bawah. Kode galat: UA401 = invalid_client, UA400 = invalid_grant, UA422 = invalid_request.
REVOKE ALL ON public.oauth_codes, public.oauth_tokens FROM app_user;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON public.oauth_grants FROM app_user;--> statement-breakpoint
GRANT SELECT ON public.oauth_grants TO app_user;--> statement-breakpoint
-- Aplikasi aktif dengan secret yang cocok; selain itu invalid_client.
CREATE OR REPLACE FUNCTION public.oauth_check_client(cid uuid, secret_hash text) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.api_clients c
    WHERE c.id = cid AND c.status = 'active' AND c.client_type = 'confidential'
      AND c.secret_hash IS NOT NULL AND c.secret_hash = oauth_check_client.secret_hash
  ) THEN
    RAISE EXCEPTION 'invalid_client' USING ERRCODE = 'UA401';
  END IF;
END
$$;--> statement-breakpoint
-- Keterangan publik aplikasi untuk halaman persetujuan; tanpa secret. Kosong bila aplikasi tidak aktif.
CREATE OR REPLACE FUNCTION public.oauth_client_info(cid uuid)
RETURNS TABLE (id uuid, name text, description text, redirect_uris text[], scopes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.id, c.name, c.description, c.redirect_uris, c.scopes
  FROM public.api_clients c WHERE c.id = cid AND c.status = 'active'
$$;--> statement-breakpoint
-- Pengguna yang sedang masuk menyetujui aplikasi: izin dicatat (scope digabung dengan yang sudah ada) dan kode
-- otorisasi 10 menit dibuat.
CREATE OR REPLACE FUNCTION public.oauth_authorize(cid uuid, ruri text, req_scopes text[], code_hash text, challenge text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  uid text := pg_catalog.current_setting('app.user_id', true);
  client public.api_clients%ROWTYPE;
BEGIN
  IF uid IS NULL OR uid = '' THEN
    RAISE EXCEPTION 'belum masuk' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO client FROM public.api_clients c WHERE c.id = cid AND c.status = 'active';
  IF NOT FOUND OR NOT (ruri = ANY (client.redirect_uris)) THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = 'UA422';
  END IF;
  IF cardinality(req_scopes) = 0 OR NOT (req_scopes <@ client.scopes) OR challenge !~ '^[A-Za-z0-9_-]{43}$' THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = 'UA422';
  END IF;
  INSERT INTO public.oauth_grants (user_id, client_id, scopes)
  VALUES (uid, cid, req_scopes)
  ON CONFLICT (user_id, client_id) DO UPDATE
    SET scopes = (SELECT array_agg(DISTINCT s ORDER BY s) FROM unnest(
                   CASE WHEN oauth_grants.revoked_at IS NULL THEN oauth_grants.scopes ELSE '{}'::text[] END || EXCLUDED.scopes) s),
        revoked_at = NULL, updated_at = now();
  INSERT INTO public.oauth_codes (code_hash, client_id, user_id, redirect_uri, scopes, code_challenge, expires_at)
  VALUES (code_hash, cid, uid, ruri, req_scopes, challenge, now() + interval '10 minutes');
END
$$;--> statement-breakpoint
-- Izin pengguna masih berlaku dan akunnya tidak nonaktif.
CREATE OR REPLACE FUNCTION public.oauth_grant_active(uid text, cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.oauth_grants g JOIN public.profiles p ON p.id = g.user_id
    WHERE g.user_id = uid AND g.client_id = cid AND g.revoked_at IS NULL AND p.disabled_at IS NULL
  )
$$;--> statement-breakpoint
-- Menukar kode otorisasi dengan token. `verifier_challenge` adalah BASE64URL(SHA-256(code_verifier)) yang dihitung
-- aplikasi. Kode yang dipakai ulang mencabut semua token hasil kode itu.
CREATE OR REPLACE FUNCTION public.oauth_exchange_code(
  code_hash text, cid uuid, secret_hash text, ruri text, verifier_challenge text, access_hash text, refresh_hash text
)
RETURNS TABLE (user_id text, scopes text[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  code public.oauth_codes%ROWTYPE;
  family uuid := gen_random_uuid();
BEGIN
  PERFORM public.oauth_check_client(cid, secret_hash);
  SELECT * INTO code FROM public.oauth_codes c WHERE c.code_hash = oauth_exchange_code.code_hash FOR UPDATE;
  IF NOT FOUND OR code.client_id <> cid THEN
    RAISE EXCEPTION 'invalid_grant' USING ERRCODE = 'UA400';
  END IF;
  IF code.used_at IS NOT NULL THEN
    UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.family_id = code.family_id AND t.revoked_at IS NULL;
    RAISE EXCEPTION 'invalid_grant' USING ERRCODE = 'UA400';
  END IF;
  IF code.expires_at < now() OR code.redirect_uri <> ruri OR code.code_challenge <> verifier_challenge
     OR NOT public.oauth_grant_active(code.user_id, cid) THEN
    RAISE EXCEPTION 'invalid_grant' USING ERRCODE = 'UA400';
  END IF;
  UPDATE public.oauth_codes c SET used_at = now(), family_id = family WHERE c.code_hash = oauth_exchange_code.code_hash;
  INSERT INTO public.oauth_tokens (token_hash, kind, client_id, user_id, scopes, family_id, expires_at) VALUES
    (access_hash, 'access', cid, code.user_id, code.scopes, family, now() + interval '1 hour'),
    (refresh_hash, 'refresh', cid, code.user_id, code.scopes, family, now() + interval '30 days');
  RETURN QUERY SELECT code.user_id, code.scopes;
END
$$;--> statement-breakpoint
-- Memutar token refresh. Token refresh yang sudah pernah dipakai (dicabut) lalu dipakai lagi mencabut seluruh
-- rangkaiannya, karena berarti tokennya bocor.
CREATE OR REPLACE FUNCTION public.oauth_refresh(old_hash text, cid uuid, secret_hash text, access_hash text, refresh_hash text)
RETURNS TABLE (user_id text, scopes text[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prev public.oauth_tokens%ROWTYPE;
BEGIN
  PERFORM public.oauth_check_client(cid, secret_hash);
  SELECT * INTO prev FROM public.oauth_tokens t
  WHERE t.token_hash = old_hash AND t.kind = 'refresh' AND t.client_id = cid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_grant' USING ERRCODE = 'UA400';
  END IF;
  IF prev.revoked_at IS NOT NULL THEN
    UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.family_id = prev.family_id AND t.revoked_at IS NULL;
    RAISE EXCEPTION 'invalid_grant' USING ERRCODE = 'UA400';
  END IF;
  IF prev.expires_at < now() OR NOT public.oauth_grant_active(prev.user_id, cid) THEN
    RAISE EXCEPTION 'invalid_grant' USING ERRCODE = 'UA400';
  END IF;
  UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.token_hash = old_hash;
  INSERT INTO public.oauth_tokens (token_hash, kind, client_id, user_id, scopes, family_id, expires_at) VALUES
    (access_hash, 'access', cid, prev.user_id, prev.scopes, prev.family_id, now() + interval '1 hour'),
    (refresh_hash, 'refresh', cid, prev.user_id, prev.scopes, prev.family_id, now() + interval '30 days');
  RETURN QUERY SELECT prev.user_id, prev.scopes;
END
$$;--> statement-breakpoint
-- RFC 7009: mencabut token milik aplikasi itu beserta rangkaiannya. Token tak dikenal diabaikan.
CREATE OR REPLACE FUNCTION public.oauth_revoke_token(hash text, cid uuid, secret_hash text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.oauth_check_client(cid, secret_hash);
  UPDATE public.oauth_tokens t SET revoked_at = now()
  WHERE t.revoked_at IS NULL AND t.family_id IN (
    SELECT x.family_id FROM public.oauth_tokens x WHERE x.token_hash = hash AND x.client_id = cid
  );
END
$$;--> statement-breakpoint
-- Token akses yang masih sah: dipakai API v1 untuk tahu pengguna, aplikasi, dan scope-nya.
CREATE OR REPLACE FUNCTION public.oauth_resolve_access(hash text)
RETURNS TABLE (user_id text, client_id uuid, scopes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT t.user_id, t.client_id, t.scopes
  FROM public.oauth_tokens t JOIN public.api_clients c ON c.id = t.client_id
  WHERE t.token_hash = hash AND t.kind = 'access' AND t.revoked_at IS NULL AND t.expires_at > now()
    AND c.status = 'active' AND public.oauth_grant_active(t.user_id, t.client_id)
$$;--> statement-breakpoint
-- Aplikasi yang diberi izin oleh pengguna yang sedang masuk, untuk Pengaturan → "Aplikasi terhubung".
CREATE OR REPLACE FUNCTION public.oauth_my_grants()
RETURNS TABLE (client_id uuid, name text, description text, scopes text[], created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT g.client_id, c.name, c.description, g.scopes, g.created_at
  FROM public.oauth_grants g JOIN public.api_clients c ON c.id = g.client_id
  WHERE g.user_id = pg_catalog.current_setting('app.user_id', true) AND g.revoked_at IS NULL
  ORDER BY g.created_at DESC
$$;--> statement-breakpoint
-- Pengguna mencabut izin sebuah aplikasi: izin ditandai dicabut dan semua tokennya dicabut.
CREATE OR REPLACE FUNCTION public.oauth_revoke_grant(cid uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  uid text := pg_catalog.current_setting('app.user_id', true);
BEGIN
  IF uid IS NULL OR uid = '' THEN
    RAISE EXCEPTION 'belum masuk' USING ERRCODE = '42501';
  END IF;
  UPDATE public.oauth_grants g SET revoked_at = now(), updated_at = now()
  WHERE g.user_id = uid AND g.client_id = cid AND g.revoked_at IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.user_id = uid AND t.client_id = cid AND t.revoked_at IS NULL;
  RETURN true;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_check_client(uuid, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_grant_active(text, uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_client_info(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_authorize(uuid, text, text[], text, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_exchange_code(text, uuid, text, text, text, text, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_refresh(text, uuid, text, text, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_revoke_token(text, uuid, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_resolve_access(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_my_grants() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.oauth_revoke_grant(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.oauth_client_info(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.oauth_authorize(uuid, text, text[], text, text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.oauth_exchange_code(text, uuid, text, text, text, text, text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.oauth_refresh(text, uuid, text, text, text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.oauth_revoke_token(text, uuid, text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.oauth_resolve_access(text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.oauth_my_grants() TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.oauth_revoke_grant(uuid) TO app_user;
