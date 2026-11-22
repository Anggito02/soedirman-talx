-- Perbaikan release-gate Fase 3 (docs/RELEASE_REPORT.md, 22 November 2026).

-- MEDIUM 1: mengeluarkan rekaman hanya bila rekaman itu memang ada di brain tersebut, dan hanya konsep yang tautannya
-- baru dihapus yang dipangkas (bukan semua konsep tanpa tautan di brain itu).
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
$$;--> statement-breakpoint

-- Pemangkasan konsep saat rekaman dihapus juga dibatasi ke konsep yang tautannya baru hilang.
CREATE OR REPLACE FUNCTION public.forget_recording(r uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me text := pg_catalog.current_setting('app.user_id', true);
  touched uuid[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.recordings x WHERE x.id = r AND x.owner_id = me) THEN
    RETURN;
  END IF;
  WITH gone AS (
    DELETE FROM public.concept_recordings WHERE recording_id = r RETURNING concept_id
  )
  SELECT pg_catalog.array_agg(concept_id) INTO touched FROM gone;
  DELETE FROM public.concepts c
    WHERE c.id = ANY (COALESCE(touched, '{}'))
      AND NOT EXISTS (SELECT 1 FROM public.concept_recordings cr WHERE cr.concept_id = c.id);
  UPDATE public.brains SET context_summary = NULL
    WHERE id IN (
      SELECT s.brain_id FROM public.brain_summaries s
      WHERE s.recording_ids @> pg_catalog.jsonb_build_array(r::text)
    );
  DELETE FROM public.brain_summaries s WHERE s.recording_ids @> pg_catalog.jsonb_build_array(r::text);
END
$$;--> statement-breakpoint

-- MEDIUM 2: embedding rekaman orang lain hanya boleh ditambahkan (tidak ditimpa) oleh editor/owner Collective Brain
-- yang memuatnya; mengubah dan menghapus hanya pemilik rekaman.
CREATE OR REPLACE FUNCTION public.can_enrich_recording(r uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.brain_recordings br
    JOIN public.brains b ON b.id = br.brain_id AND b.type = 'collective'
    WHERE br.recording_id = r AND public.can_edit_brain(b.id)
  )
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.can_enrich_recording(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.can_enrich_recording(uuid) TO app_user;--> statement-breakpoint
CREATE POLICY "recording_embeddings_delete" ON "recording_embeddings" AS PERMISSIVE FOR DELETE TO public USING (exists (select 1 from recordings r where r.id = "recording_embeddings"."recording_id" and r.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
ALTER POLICY "recording_embeddings_write" ON "recording_embeddings" TO public WITH CHECK (exists (select 1 from recordings r where r.id = "recording_embeddings"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or can_enrich_recording("recording_embeddings"."recording_id"));--> statement-breakpoint
ALTER POLICY "recording_embeddings_update" ON "recording_embeddings" TO public USING (exists (select 1 from recordings r where r.id = "recording_embeddings"."recording_id" and r.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from recordings r where r.id = "recording_embeddings"."recording_id" and r.owner_id = current_setting('app.user_id', true)));