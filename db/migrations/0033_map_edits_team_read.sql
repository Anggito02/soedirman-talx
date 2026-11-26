-- Perbaikan release-gate bagian 35 (27 November 2026): suntingan peta versi tim tidak terbaca lagi setelah rekaman
-- dikeluarkan dari Collective Brain.
-- 1. Kebijakan baca bagian Collective mensyaratkan rekaman masih ada di brain itu (riwayat ikut, karena kebijakan
--    map_edit_versions membaca lewat map_edits).
-- 2. remove_recording_from_brain ikut menghapus suntingan versi brain itu (bukan Main Brain), seperti summary dan link
--    berbagi versi tim. Link versi tim sudah terhapus di sana, jadi open_share_link tidak perlu diubah.
-- Hanya mempersempit akses dan menambah pembersihan; kode lama tidak terpengaruh.
ALTER POLICY "map_edits_read" ON "map_edits" TO public USING (exists (select 1 from recordings r where r.id = "map_edits"."recording_id" and r.owner_id = current_setting('app.user_id', true))
    or (can_read_brain("map_edits"."brain_id") and recording_in_brain("map_edits"."recording_id", "map_edits"."brain_id")
        and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type = 'collective')));--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.remove_recording_from_brain(r uuid, b uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me text := pg_catalog.current_setting('app.user_id', true);
  is_main boolean;
  touched uuid[];
BEGIN
  SELECT x.type = 'main' INTO is_main FROM public.brains x WHERE x.id = b;
  IF is_main IS NULL THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.brain_recordings br WHERE br.brain_id = b AND br.recording_id = r) THEN
    RETURN false;
  END IF;
  IF is_main THEN
    -- Main Brain: hanya pemilik rekaman, dan hanya dari Main Brain miliknya sendiri.
    IF NOT EXISTS (
      SELECT 1 FROM public.recordings x JOIN public.brains y ON y.id = b
      WHERE x.id = r AND x.owner_id = me AND y.owner_id = me
    ) THEN
      RETURN false;
    END IF;
  ELSIF NOT (
    EXISTS (SELECT 1 FROM public.recordings x WHERE x.id = r AND x.owner_id = me)
    OR public.is_brain_owner(b)
  ) THEN
    RETURN false;
  END IF;
  DELETE FROM public.brain_recordings WHERE brain_id = b AND recording_id = r;
  IF NOT is_main THEN
    DELETE FROM public.summaries WHERE brain_id = b AND recording_id = r;
    DELETE FROM public.summary_jobs WHERE brain_id = b AND recording_id = r;
    -- Link berbagi versi brain ini ikut mati (docs/PLAN.md bagian 27).
    DELETE FROM public.share_links WHERE brain_id = b AND recording_id = r;
    -- Suntingan peta versi tim ikut terhapus (docs/PLAN.md bagian 35, perbaikan release-gate).
    DELETE FROM public.map_edits WHERE brain_id = b AND recording_id = r;
  END IF;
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
  IF NOT is_main AND EXISTS (
    SELECT 1 FROM public.brain_summaries s
    WHERE s.brain_id = b AND s.recording_ids @> pg_catalog.jsonb_build_array(r::text)
  ) THEN
    DELETE FROM public.brain_summaries WHERE brain_id = b;
    UPDATE public.brains SET context_summary = NULL WHERE id = b;
  END IF;
  RETURN true;
END
$$;
