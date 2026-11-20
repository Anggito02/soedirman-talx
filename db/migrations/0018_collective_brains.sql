CREATE TYPE "public"."brain_role" AS ENUM('owner', 'editor', 'viewer');--> statement-breakpoint
CREATE TABLE "brain_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brain_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"role" "brain_role" NOT NULL,
	"created_by" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brain_invites_role_not_owner" CHECK (role <> 'owner')
);
--> statement-breakpoint
ALTER TABLE "brain_invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "brain_members" (
	"brain_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "brain_role" DEFAULT 'viewer' NOT NULL,
	"invite_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brain_members_brain_id_user_id_pk" PRIMARY KEY("brain_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "brain_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brain_invites" ADD CONSTRAINT "brain_invites_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brain_invites" ADD CONSTRAINT "brain_invites_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brain_members" ADD CONSTRAINT "brain_members_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brain_members" ADD CONSTRAINT "brain_members_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "brain_invites_token_idx" ON "brain_invites" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "brain_invites_brain_idx" ON "brain_invites" USING btree ("brain_id");--> statement-breakpoint
CREATE INDEX "brain_members_user_idx" ON "brain_members" USING btree ("user_id");--> statement-breakpoint
-- Fase 3 potongan pertama (docs/PLAN.md bagian 14): pemeriksa hak akses Collective Brain.
-- SECURITY DEFINER dengan search_path terkunci (seperti migrasi 0004), supaya kebijakan antartabel tidak
-- saling memanggil tanpa henti. Semuanya hanya menjawab untuk pengguna yang sedang aktif (app.user_id).

-- Peran pengguna aktif di sebuah brain: 'owner' untuk pemilik brain apa pun, peran di brain_members untuk
-- anggota Collective Brain, atau NULL.
CREATE OR REPLACE FUNCTION public.brain_role(b uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.brains x
      WHERE x.id = b AND x.owner_id = pg_catalog.current_setting('app.user_id', true)
    ) THEN 'owner'
    ELSE (
      SELECT m.role::text FROM public.brain_members m
      JOIN public.brains x ON x.id = m.brain_id AND x.type = 'collective'
      WHERE m.brain_id = b AND m.user_id = pg_catalog.current_setting('app.user_id', true)
    )
  END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.can_read_brain(b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.brain_role(b) IS NOT NULL
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.can_edit_brain(b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE(public.brain_role(b) IN ('owner', 'editor'), false)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.is_brain_owner(b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT COALESCE(public.brain_role(b) = 'owner', false)
$$;--> statement-breakpoint

-- Aturan 1: rekaman terlihat oleh anggota Collective Brain tempat rekaman itu dimasukkan (termasuk pembuatnya).
CREATE OR REPLACE FUNCTION public.recording_shared_with_me(r uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.brain_recordings br
    JOIN public.brains b ON b.id = br.brain_id AND b.type = 'collective'
    WHERE br.recording_id = r
      AND (
        b.owner_id = pg_catalog.current_setting('app.user_id', true)
        OR EXISTS (
          SELECT 1 FROM public.brain_members m
          WHERE m.brain_id = b.id AND m.user_id = pg_catalog.current_setting('app.user_id', true)
        )
      )
  )
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.recording_in_brain(r uuid, b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.brain_recordings br WHERE br.recording_id = r AND br.brain_id = b)
$$;--> statement-breakpoint

-- Keputusan 6: nama terlihat oleh sesama anggota Collective Brain yang sama.
CREATE OR REPLACE FUNCTION public.shares_brain_with(u text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.brains b
    WHERE b.type = 'collective'
      AND (b.owner_id = u OR EXISTS (SELECT 1 FROM public.brain_members m WHERE m.brain_id = b.id AND m.user_id = u))
      AND (
        b.owner_id = pg_catalog.current_setting('app.user_id', true)
        OR EXISTS (
          SELECT 1 FROM public.brain_members m
          WHERE m.brain_id = b.id AND m.user_id = pg_catalog.current_setting('app.user_id', true)
        )
      )
  )
$$;--> statement-breakpoint

-- Halaman undangan: calon anggota belum bisa membaca brain-nya, jadi informasi singkat dibaca lewat token.
CREATE OR REPLACE FUNCTION public.peek_brain_invite(token text)
RETURNS TABLE (brain_id uuid, brain_name text, role text, inviter text, valid boolean, member boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.id, b.name, i.role::text, p.name,
         i.revoked_at IS NULL AND i.expires_at > pg_catalog.now(),
         public.brain_role(b.id) IS NOT NULL
  FROM public.brain_invites i
  JOIN public.brains b ON b.id = i.brain_id AND b.type = 'collective'
  JOIN public.profiles p ON p.id = i.created_by
  WHERE i.token_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(token, 'UTF8')), 'hex')
$$;--> statement-breakpoint

-- Menerima undangan: pengguna aktif menjadi anggota dengan peran undangan. Aman diulang; anggota yang sudah ada
-- tidak diubah perannya (tidak bisa dipakai untuk menurunkan atau menaikkan peran).
CREATE OR REPLACE FUNCTION public.accept_brain_invite(token text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me text := pg_catalog.current_setting('app.user_id', true);
  inv record;
BEGIN
  IF me IS NULL OR me = '' THEN
    RAISE EXCEPTION 'invite_no_user' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = me) THEN
    RAISE EXCEPTION 'invite_no_profile' USING ERRCODE = '42501';
  END IF;
  SELECT i.id, i.brain_id, i.role, b.owner_id INTO inv
  FROM public.brain_invites i
  JOIN public.brains b ON b.id = i.brain_id AND b.type = 'collective'
  WHERE i.token_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(token, 'UTF8')), 'hex')
    AND i.revoked_at IS NULL
    AND i.expires_at > pg_catalog.now();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invite_invalid' USING ERRCODE = 'P0002';
  END IF;
  IF inv.owner_id <> me THEN
    INSERT INTO public.brain_members (brain_id, user_id, role, invite_id)
    VALUES (inv.brain_id, me, inv.role, inv.id)
    ON CONFLICT (brain_id, user_id) DO NOTHING;
  END IF;
  RETURN inv.brain_id;
END
$$;--> statement-breakpoint

-- Aturan 5: mengeluarkan rekaman dari brain menghapus summary versi brain itu, status penyusunannya, keterkaitan
-- konsepnya, konsep yang hanya berasal dari rekaman itu, dan summary brain yang memuatnya. Boleh oleh pemilik
-- rekaman atau pemilik brain. Main Brain tidak bisa (setiap rekaman selalu ada di sana).
CREATE OR REPLACE FUNCTION public.remove_recording_from_brain(r uuid, b uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me text := pg_catalog.current_setting('app.user_id', true);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.brains x WHERE x.id = b AND x.type <> 'main') THEN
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
  DELETE FROM public.concept_recordings cr
    USING public.concepts c
    WHERE c.id = cr.concept_id AND c.brain_id = b AND cr.recording_id = r;
  DELETE FROM public.concepts c
    WHERE c.brain_id = b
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

-- Dipanggil sebelum rekaman dihapus pemiliknya: membersihkan turunan rekaman di semua brain, termasuk
-- Collective Brain tempat pemiliknya hanya `viewer` (bagian 12: hapus rekaman menghapus semua turunannya).
CREATE OR REPLACE FUNCTION public.forget_recording(r uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me text := pg_catalog.current_setting('app.user_id', true);
  touched uuid[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.recordings x WHERE x.id = r AND x.owner_id = me) THEN
    RETURN;
  END IF;
  SELECT pg_catalog.array_agg(DISTINCT c.brain_id) INTO touched
    FROM public.concept_recordings cr JOIN public.concepts c ON c.id = cr.concept_id
    WHERE cr.recording_id = r;
  DELETE FROM public.concept_recordings WHERE recording_id = r;
  DELETE FROM public.concepts c
    WHERE c.brain_id = ANY (COALESCE(touched, '{}'))
      AND NOT EXISTS (SELECT 1 FROM public.concept_recordings cr WHERE cr.concept_id = c.id);
  UPDATE public.brains SET context_summary = NULL
    WHERE id IN (
      SELECT s.brain_id FROM public.brain_summaries s
      WHERE s.recording_ids @> pg_catalog.jsonb_build_array(r::text)
    );
  DELETE FROM public.brain_summaries s WHERE s.recording_ids @> pg_catalog.jsonb_build_array(r::text);
END
$$;--> statement-breakpoint

-- Pemilik dan workspace brain tidak boleh dipindahkan (pemilik tambahan Collective Brain bisa mengubah brain,
-- tetapi tidak bisa mengambil alih kepemilikannya).
CREATE OR REPLACE FUNCTION public.brains_owner_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id THEN
    RAISE EXCEPTION 'Pemilik brain tidak bisa diubah' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER brains_owner_immutable BEFORE UPDATE ON "brains" FOR EACH ROW EXECUTE FUNCTION public.brains_owner_immutable();--> statement-breakpoint

-- Anggota hanya untuk Collective Brain; brain_id dan user_id baris anggota tidak boleh dipindahkan.
CREATE OR REPLACE FUNCTION public.brain_members_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.brain_id IS DISTINCT FROM OLD.brain_id OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    RAISE EXCEPTION 'Anggota brain tidak bisa dipindahkan' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.brains b WHERE b.id = NEW.brain_id AND b.type = 'collective') THEN
    RAISE EXCEPTION 'Anggota hanya untuk Collective Brain' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER brain_members_guard BEFORE INSERT OR UPDATE ON "brain_members" FOR EACH ROW EXECUTE FUNCTION public.brain_members_guard();--> statement-breakpoint

REVOKE ALL ON FUNCTION public.brain_role(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.can_read_brain(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.can_edit_brain(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.is_brain_owner(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.recording_shared_with_me(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.recording_in_brain(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.shares_brain_with(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.peek_brain_invite(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.accept_brain_invite(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.remove_recording_from_brain(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.forget_recording(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.brain_role(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.can_read_brain(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.can_edit_brain(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.is_brain_owner(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.recording_shared_with_me(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.recording_in_brain(uuid, uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.shares_brain_with(text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.peek_brain_invite(text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.accept_brain_invite(text) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.remove_recording_from_brain(uuid, uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.forget_recording(uuid) TO app_user;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.brain_members, public.brain_invites TO app_user;--> statement-breakpoint
DROP POLICY "brain_recordings_owner" ON "brain_recordings" CASCADE;--> statement-breakpoint
DROP POLICY "brain_summaries_owner" ON "brain_summaries" CASCADE;--> statement-breakpoint
DROP POLICY "concept_recordings_owner" ON "concept_recordings" CASCADE;--> statement-breakpoint
DROP POLICY "concepts_owner" ON "concepts" CASCADE;--> statement-breakpoint
DROP POLICY "glossary_terms_owner" ON "glossary_terms" CASCADE;--> statement-breakpoint
DROP POLICY "relations_owner" ON "relations" CASCADE;--> statement-breakpoint
DROP POLICY "summaries_owner" ON "summaries" CASCADE;--> statement-breakpoint
DROP POLICY "summary_jobs_owner" ON "summary_jobs" CASCADE;--> statement-breakpoint
CREATE POLICY "brains_member_read" ON "brains" AS PERMISSIVE FOR SELECT TO public USING (type = 'collective' and can_read_brain("brains"."id"));--> statement-breakpoint
CREATE POLICY "brains_coowner_update" ON "brains" AS PERMISSIVE FOR UPDATE TO public USING (type = 'collective' and is_brain_owner("brains"."id")) WITH CHECK (type = 'collective' and is_brain_owner("brains"."id"));--> statement-breakpoint
CREATE POLICY "brains_coowner_delete" ON "brains" AS PERMISSIVE FOR DELETE TO public USING (type = 'collective' and is_brain_owner("brains"."id"));--> statement-breakpoint
CREATE POLICY "extractions_member_read" ON "extractions" AS PERMISSIVE FOR SELECT TO public USING (recording_shared_with_me("extractions"."recording_id"));--> statement-breakpoint
CREATE POLICY "profiles_brain_peers" ON "profiles" AS PERMISSIVE FOR SELECT TO public USING (shares_brain_with(id));--> statement-breakpoint
CREATE POLICY "recording_chunks_member_read" ON "recording_chunks" AS PERMISSIVE FOR SELECT TO public USING (recording_shared_with_me("recording_chunks"."recording_id"));--> statement-breakpoint
CREATE POLICY "recording_speakers_member_read" ON "recording_speakers" AS PERMISSIVE FOR SELECT TO public USING (recording_shared_with_me("recording_speakers"."recording_id"));--> statement-breakpoint
CREATE POLICY "recordings_member_read" ON "recordings" AS PERMISSIVE FOR SELECT TO public USING (recording_shared_with_me("recordings"."id"));--> statement-breakpoint
CREATE POLICY "transcript_segments_member_read" ON "transcript_segments" AS PERMISSIVE FOR SELECT TO public USING (recording_shared_with_me("transcript_segments"."recording_id"));--> statement-breakpoint
CREATE POLICY "brain_invites_owner" ON "brain_invites" AS PERMISSIVE FOR ALL TO public USING (is_brain_owner("brain_invites"."brain_id")) WITH CHECK (is_brain_owner("brain_invites"."brain_id") and created_by = current_setting('app.user_id', true)
        and exists (select 1 from brains b where b.id = brain_id and b.type = 'collective'));--> statement-breakpoint
CREATE POLICY "brain_members_read" ON "brain_members" AS PERMISSIVE FOR SELECT TO public USING (can_read_brain("brain_members"."brain_id"));--> statement-breakpoint
CREATE POLICY "brain_members_owner_update" ON "brain_members" AS PERMISSIVE FOR UPDATE TO public USING (is_brain_owner("brain_members"."brain_id")) WITH CHECK (is_brain_owner("brain_members"."brain_id"));--> statement-breakpoint
CREATE POLICY "brain_members_remove" ON "brain_members" AS PERMISSIVE FOR DELETE TO public USING (is_brain_owner("brain_members"."brain_id") or user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER POLICY "feedback_owner" ON "feedback" TO public USING (owner_id = current_setting('app.user_id', true)) WITH CHECK (owner_id = current_setting('app.user_id', true)
        and (recording_id is null or exists (select 1 from recordings r where r.id = recording_id and r.owner_id = current_setting('app.user_id', true)))
        and (brain_id is null or can_read_brain("feedback"."brain_id")));