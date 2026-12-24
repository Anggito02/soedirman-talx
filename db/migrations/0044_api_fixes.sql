CREATE TABLE "api_client_usage" (
	"client_id" uuid NOT NULL,
	"day" date NOT NULL,
	"recordings" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "api_client_usage_client_id_day_pk" PRIMARY KEY("client_id","day")
);
--> statement-breakpoint
ALTER TABLE "api_client_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "api_client_usage" ADD CONSTRAINT "api_client_usage_client_id_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."api_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oauth_codes_client_idx" ON "oauth_codes" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_codes_user_idx" ON "oauth_codes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_tokens_client_idx" ON "oauth_tokens" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_tokens_expires_idx" ON "oauth_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "recordings_client_owner_request_idx" ON "recordings" USING btree ("client_id","owner_id","client_request_id") WHERE client_request_id is not null;--> statement-breakpoint
DROP INDEX "recordings_client_request_idx";
--> statement-breakpoint
-- Perbaikan release-gate bagian 41 (24 Desember 2026).
REVOKE ALL ON public.api_client_usage FROM app_user;--> statement-breakpoint
-- Mengambil satu jatah rekaman hari ini (WIB) untuk aplikasi; atomik, jadi permintaan serentak tidak melewati batas, dan
-- tidak kembali saat rekaman dihapus.
CREATE OR REPLACE FUNCTION public.api_client_take_quota(cid uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  lim integer;
  today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  taken integer;
BEGIN
  SELECT c.daily_recording_limit INTO lim FROM public.api_clients c WHERE c.id = cid;
  IF lim IS NULL OR lim <= 0 THEN
    RETURN false;
  END IF;
  INSERT INTO public.api_client_usage AS u (client_id, day, recordings) VALUES (cid, today, 1)
  ON CONFLICT (client_id, day) DO UPDATE SET recordings = u.recordings + 1 WHERE u.recordings < lim
  RETURNING u.recordings INTO taken;
  RETURN taken IS NOT NULL;
END
$$;--> statement-breakpoint
-- Token akses yang masih sah, dengan scope diiriskan dengan scope aplikasi saat ini (scope yang dicabut admin langsung
-- tidak berlaku).
CREATE OR REPLACE FUNCTION public.oauth_resolve_access(hash text)
RETURNS TABLE (user_id text, client_id uuid, scopes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT t.user_id, t.client_id, s.kept
  FROM public.oauth_tokens t
  JOIN public.api_clients c ON c.id = t.client_id
  CROSS JOIN LATERAL (SELECT coalesce(array_agg(x ORDER BY x), '{}') AS kept FROM unnest(t.scopes) x WHERE x = ANY (c.scopes)) s
  WHERE t.token_hash = hash AND t.kind = 'access' AND t.revoked_at IS NULL AND t.expires_at > now()
    AND c.status = 'active' AND cardinality(s.kept) > 0 AND public.oauth_grant_active(t.user_id, t.client_id)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.oauth_refresh(old_hash text, cid uuid, secret_hash text, access_hash text, refresh_hash text)
RETURNS TABLE (user_id text, scopes text[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prev public.oauth_tokens%ROWTYPE;
  kept text[];
BEGIN
  PERFORM public.oauth_check_client(cid, secret_hash);
  SELECT * INTO prev FROM public.oauth_tokens t
  WHERE t.token_hash = old_hash AND t.kind = 'refresh' AND t.client_id = cid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_grant' USING ERRCODE = 'UA400';
  END IF;
  IF prev.revoked_at IS NOT NULL THEN
    -- Tanpa galat, supaya pencabutan ini tidak ikut dibatalkan; hasil kosong dibaca aplikasi sebagai invalid_grant.
    UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.family_id = prev.family_id AND t.revoked_at IS NULL;
    RETURN;
  END IF;
  IF prev.expires_at < now() OR NOT public.oauth_grant_active(prev.user_id, cid) THEN
    RAISE EXCEPTION 'invalid_grant' USING ERRCODE = 'UA400';
  END IF;
  -- Scope yang sudah dicabut admin dari aplikasi tidak ikut diperpanjang.
  SELECT coalesce(array_agg(x ORDER BY x), '{}') INTO kept
  FROM unnest(prev.scopes) x WHERE x = ANY ((SELECT c.scopes FROM public.api_clients c WHERE c.id = cid));
  UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.token_hash = old_hash;
  IF cardinality(kept) = 0 THEN
    RETURN;
  END IF;
  INSERT INTO public.oauth_tokens (token_hash, kind, client_id, user_id, scopes, family_id, expires_at) VALUES
    (access_hash, 'access', cid, prev.user_id, kept, prev.family_id, now() + interval '1 hour'),
    (refresh_hash, 'refresh', cid, prev.user_id, kept, prev.family_id, now() + interval '30 days');
  RETURN QUERY SELECT prev.user_id, kept;
END
$$;--> statement-breakpoint
-- Pembersihan harian (Cron): kode dan token yang kedaluwarsa lebih dari sehari lalu. Token refresh yang dicabut tetap
-- disimpan sampai kedaluwarsa, supaya pemakaian ulangnya masih terdeteksi.
CREATE OR REPLACE FUNCTION public.purge_oauth() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  codes integer;
  tokens integer;
BEGIN
  DELETE FROM public.oauth_codes c WHERE c.expires_at < now() - interval '1 day';
  GET DIAGNOSTICS codes = ROW_COUNT;
  DELETE FROM public.oauth_tokens t WHERE t.expires_at < now() - interval '1 day';
  GET DIAGNOSTICS tokens = ROW_COUNT;
  RETURN codes + tokens;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.api_client_take_quota(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.purge_oauth() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.api_client_take_quota(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.purge_oauth() TO app_user;
