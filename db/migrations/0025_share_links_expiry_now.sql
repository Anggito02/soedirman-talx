-- Batas 30 hari link berbagi dihitung dari now(), bukan dari created_at yang bisa diisi pembuat link
-- (RELEASE_REPORT 24 November 2026, MEDIUM 1). Hanya mempersempit izin INSERT; kode yang berjalan tidak berubah.
ALTER POLICY "share_links_create" ON "share_links" TO public WITH CHECK (created_by = current_setting('app.user_id', true) and revoked_at is null and view_count = 0
        and created_at between now() - interval '1 minute' and now() + interval '1 minute'
        and expires_at <= now() + interval '30 days 1 minute' and (
        (brain_id is null and exists (select 1 from recordings r where r.id = "share_links"."recording_id" and r.owner_id = current_setting('app.user_id', true)))
        or (brain_id is not null
            and exists (select 1 from brains b where b.id = brain_id and b.type = 'collective')
            and can_edit_brain("share_links"."brain_id") and recording_in_brain("share_links"."recording_id", "share_links"."brain_id"))));