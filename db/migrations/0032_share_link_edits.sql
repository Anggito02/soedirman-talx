-- Link berbagi menampilkan suntingan peta terbaru (docs/PLAN.md bagian 35, potongan 4). `open_share_link` kini juga
-- mengembalikan:
-- - `edits`: mind map dan peta konsep yang pernah disimpan untuk versi summary link itu (Main Brain pemilik untuk
--   summary dasar, atau Collective Brain untuk versi tim), dengan waktu suntingan terakhir tanpa nama penyunting;
-- - `speakers`: nama pembicara saat ini, hanya untuk link yang menyamarkan nama, supaya server bisa menyamarkan teks
--   suntingan. Nama ini dipakai server dan tidak ditampilkan.
-- Kode lama hanya membaca `snapshot` dan `expiresAt`, jadi aman dijalankan sebelum deploy.
CREATE OR REPLACE FUNCTION public.open_share_link(h text) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH link AS (
    UPDATE public.share_links
       SET view_count = view_count + 1
     WHERE token_hash = h AND revoked_at IS NULL AND expires_at > pg_catalog.now()
    RETURNING snapshot, expires_at, recording_id, brain_id, anonymized
  ), target AS (
    SELECT l.*, COALESCE(
      l.brain_id,
      (SELECT b.id FROM public.brains b JOIN public.recordings r ON r.owner_id = b.owner_id
        WHERE r.id = l.recording_id AND b.type = 'main')
    ) AS edit_brain
    FROM link l
  )
  SELECT pg_catalog.jsonb_build_object(
    'snapshot', t.snapshot,
    'expiresAt', t.expires_at,
    'edits', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', e.kind, 'doc', e.doc, 'editedAt', e.edited_at))
      FROM public.map_edits e
      WHERE e.recording_id = t.recording_id AND e.brain_id = t.edit_brain AND e.edited_at IS NOT NULL
    ), '[]'::jsonb),
    'speakers', CASE WHEN t.anonymized THEN COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('speaker', s.speaker, 'name', s.name))
      FROM public.recording_speakers s
      WHERE s.recording_id = t.recording_id AND s.name IS NOT NULL
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  )
  FROM target t;
$$;
