-- Perbaikan 0044: `ANY (subquery)` membandingkan teks dengan baris array; scope aplikasi dibaca ke variabel dulu.
CREATE OR REPLACE FUNCTION public.oauth_refresh(old_hash text, cid uuid, secret_hash text, access_hash text, refresh_hash text)
RETURNS TABLE (user_id text, scopes text[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prev public.oauth_tokens%ROWTYPE;
  kept text[];
  allowed text[];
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
  SELECT c.scopes INTO allowed FROM public.api_clients c WHERE c.id = cid;
  SELECT coalesce(array_agg(x ORDER BY x), '{}') INTO kept FROM unnest(prev.scopes) x WHERE x = ANY (allowed);
  UPDATE public.oauth_tokens t SET revoked_at = now() WHERE t.token_hash = old_hash;
  IF cardinality(kept) = 0 THEN
    RETURN;
  END IF;
  INSERT INTO public.oauth_tokens (token_hash, kind, client_id, user_id, scopes, family_id, expires_at) VALUES
    (access_hash, 'access', cid, prev.user_id, kept, prev.family_id, now() + interval '1 hour'),
    (refresh_hash, 'refresh', cid, prev.user_id, kept, prev.family_id, now() + interval '30 days');
  RETURN QUERY SELECT prev.user_id, kept;
END
$$;
