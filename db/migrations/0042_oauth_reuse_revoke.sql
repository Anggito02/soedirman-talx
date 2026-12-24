-- Kode atau token refresh yang dipakai ulang mencabut rangkaiannya tanpa melempar galat (galat membatalkan
-- pencabutannya). Hasil kosong berarti invalid_grant (docs/PLAN.md bagian 41.2).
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
    -- Tanpa galat, supaya pencabutan ini tidak ikut dibatalkan; hasil kosong dibaca aplikasi sebagai invalid_grant.
    UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.family_id = code.family_id AND t.revoked_at IS NULL;
    RETURN;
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
    -- Tanpa galat, supaya pencabutan ini tidak ikut dibatalkan; hasil kosong dibaca aplikasi sebagai invalid_grant.
    UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.family_id = prev.family_id AND t.revoked_at IS NULL;
    RETURN;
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
$$;
