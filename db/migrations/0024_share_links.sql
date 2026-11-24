CREATE TABLE "share_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recording_id" uuid NOT NULL,
	"brain_id" uuid,
	"created_by" text NOT NULL,
	"token_hash" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"anonymized" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"view_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_links_token_hash_valid" CHECK (token_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "share_links_expiry_valid" CHECK (expires_at > created_at and expires_at <= created_at + interval '30 days 1 minute'),
	CONSTRAINT "share_links_snapshot_size" CHECK (pg_column_size(snapshot) <= 262144)
);
--> statement-breakpoint
ALTER TABLE "share_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "share_links_token_idx" ON "share_links" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "share_links_recording_idx" ON "share_links" USING btree ("recording_id");--> statement-breakpoint
CREATE INDEX "share_links_expires_idx" ON "share_links" USING btree ("expires_at");--> statement-breakpoint
CREATE POLICY "share_links_read" ON "share_links" AS PERMISSIVE FOR SELECT TO public USING ("share_links"."created_by" = current_setting('app.user_id', true) or exists (select 1 from recordings r where r.id = "share_links"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or ("share_links"."brain_id" is not null and is_brain_owner("share_links"."brain_id")));--> statement-breakpoint
CREATE POLICY "share_links_create" ON "share_links" AS PERMISSIVE FOR INSERT TO public WITH CHECK (created_by = current_setting('app.user_id', true) and revoked_at is null and view_count = 0 and (
        (brain_id is null and exists (select 1 from recordings r where r.id = "share_links"."recording_id" and r.owner_id = current_setting('app.user_id', true)))
        or (brain_id is not null
            and exists (select 1 from brains b where b.id = brain_id and b.type = 'collective')
            and can_edit_brain("share_links"."brain_id") and recording_in_brain("share_links"."recording_id", "share_links"."brain_id"))));--> statement-breakpoint
CREATE POLICY "share_links_revoke" ON "share_links" AS PERMISSIVE FOR UPDATE TO public USING ("share_links"."created_by" = current_setting('app.user_id', true) or exists (select 1 from recordings r where r.id = "share_links"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or ("share_links"."brain_id" is not null and is_brain_owner("share_links"."brain_id"))) WITH CHECK ("share_links"."created_by" = current_setting('app.user_id', true) or exists (select 1 from recordings r where r.id = "share_links"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or ("share_links"."brain_id" is not null and is_brain_owner("share_links"."brain_id")));--> statement-breakpoint
CREATE POLICY "share_links_delete" ON "share_links" AS PERMISSIVE FOR DELETE TO public USING ("share_links"."created_by" = current_setting('app.user_id', true) or exists (select 1 from recordings r where r.id = "share_links"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or ("share_links"."brain_id" is not null and is_brain_owner("share_links"."brain_id")));
--> statement-breakpoint
-- Link berbagi publik (docs/PLAN.md bagian 27). Pengguna hanya boleh mengubah `revoked_at` (mencabut).
GRANT SELECT, INSERT, DELETE ON public.share_links TO app_user;--> statement-breakpoint
GRANT UPDATE (revoked_at) ON public.share_links TO app_user;--> statement-breakpoint

-- Membuka link oleh penerima tanpa login: hanya salinan link yang masih berlaku, dan jumlah dibuka bertambah.
-- Link yang kedaluwarsa, dicabut, atau tidak ada sama-sama mengembalikan NULL.
CREATE OR REPLACE FUNCTION public.open_share_link(h text) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public.share_links
     SET view_count = view_count + 1
   WHERE token_hash = h AND revoked_at IS NULL AND expires_at > pg_catalog.now()
  RETURNING pg_catalog.jsonb_build_object('snapshot', snapshot, 'expiresAt', expires_at);
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.open_share_link(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.open_share_link(text) TO app_user;--> statement-breakpoint

-- Pembersihan harian (Cron Trigger): link yang kedaluwarsa atau dicabut lebih dari satu hari lalu.
CREATE OR REPLACE FUNCTION public.purge_share_links() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH gone AS (
    DELETE FROM public.share_links
     WHERE expires_at < pg_catalog.now() - interval '1 day'
        OR revoked_at < pg_catalog.now() - interval '1 day'
    RETURNING 1
  )
  SELECT pg_catalog.count(*)::integer FROM gone;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.purge_share_links() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.purge_share_links() TO app_user;--> statement-breakpoint

-- Mengeluarkan rekaman dari brain juga menghapus link berbagi versi brain itu.
CREATE OR REPLACE FUNCTION public.remove_recording_from_brain(r uuid, b uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me text := pg_catalog.current_setting('app.user_id', true);
  touched uuid[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.brains x WHERE x.id = b AND x.type <> 'main') THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.brain_recordings br WHERE br.brain_id = b AND br.recording_id = r) THEN
    RETURN false;
  END IF;
  IF NOT (
    EXISTS (SELECT 1 FROM public.recordings x WHERE x.id = r AND x.owner_id = me)
    OR public.is_brain_owner(b)
  ) THEN
    RETURN false;
  END IF;
  DELETE FROM public.brain_recordings WHERE brain_id = b AND recording_id = r;
  DELETE FROM public.summaries WHERE brain_id = b AND recording_id = r;
  DELETE FROM public.summary_jobs WHERE brain_id = b AND recording_id = r;
  -- Link berbagi versi brain ini ikut mati (docs/PLAN.md bagian 27).
  DELETE FROM public.share_links WHERE brain_id = b AND recording_id = r;
  WITH gone AS (
    DELETE FROM public.concept_recordings cr
      USING public.concepts c
      WHERE c.id = cr.concept_id AND c.brain_id = b AND cr.recording_id = r
      RETURNING cr.concept_id
  )
  SELECT pg_catalog.array_agg(concept_id) INTO touched FROM gone;
  DELETE FROM public.concepts c
    WHERE c.id = ANY (COALESCE(touched, '{}'))
      AND NOT EXISTS (SELECT 1 FROM public.concept_recordings cr WHERE cr.concept_id = c.id);
  IF EXISTS (
    SELECT 1 FROM public.brain_summaries s
    WHERE s.brain_id = b AND s.recording_ids @> pg_catalog.jsonb_build_array(r::text)
  ) THEN
    DELETE FROM public.brain_summaries WHERE brain_id = b;
    UPDATE public.brains SET context_summary = NULL WHERE id = b;
  END IF;
  RETURN true;
END
$$;
