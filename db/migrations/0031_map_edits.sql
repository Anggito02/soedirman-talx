-- Suntingan mind map dan peta konsep (docs/PLAN.md bagian 35, potongan 1). Hanya menambah tabel baru; kode lama tidak
-- memakainya. Baca sama dengan summary versi itu; tulis hanya pemilik rekaman (versi Main/Private Brain) atau editor dan
-- pemilik Collective Brain (versi tim).
CREATE TYPE "public"."map_kind" AS ENUM('mindmap', 'concept');--> statement-breakpoint
CREATE TABLE "map_edit_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"edit_id" uuid NOT NULL,
	"doc" jsonb NOT NULL,
	"version" integer NOT NULL,
	"saved_by" text,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "map_edit_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "map_edits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recording_id" uuid NOT NULL,
	"brain_id" uuid NOT NULL,
	"kind" "map_kind" NOT NULL,
	"doc" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"source_hash" text,
	"edited_by" text,
	"edited_at" timestamp with time zone,
	"locked_by" text,
	"lock_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "map_edits_doc_size" CHECK (octet_length("map_edits"."doc"::text) <= 300000)
);
--> statement-breakpoint
ALTER TABLE "map_edits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "map_edit_versions" ADD CONSTRAINT "map_edit_versions_edit_id_map_edits_id_fk" FOREIGN KEY ("edit_id") REFERENCES "public"."map_edits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_edit_versions" ADD CONSTRAINT "map_edit_versions_saved_by_profiles_id_fk" FOREIGN KEY ("saved_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_edits" ADD CONSTRAINT "map_edits_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_edits" ADD CONSTRAINT "map_edits_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_edits" ADD CONSTRAINT "map_edits_edited_by_profiles_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_edits" ADD CONSTRAINT "map_edits_locked_by_profiles_id_fk" FOREIGN KEY ("locked_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "map_edit_versions_edit_idx" ON "map_edit_versions" USING btree ("edit_id","saved_at");--> statement-breakpoint
CREATE UNIQUE INDEX "map_edits_target_idx" ON "map_edits" USING btree ("recording_id","brain_id","kind");--> statement-breakpoint
CREATE INDEX "map_edits_brain_id_idx" ON "map_edits" USING btree ("brain_id");--> statement-breakpoint
CREATE POLICY "map_edit_versions_read" ON "map_edit_versions" AS PERMISSIVE FOR SELECT TO public USING (exists (select 1 from map_edits e where e.id = "map_edit_versions"."edit_id"));--> statement-breakpoint
CREATE POLICY "map_edit_versions_write" ON "map_edit_versions" AS PERMISSIVE FOR INSERT TO public WITH CHECK (exists (select 1 from map_edits e where e.id = "map_edit_versions"."edit_id" and can_edit_brain(e.brain_id) and (
    (exists (select 1 from recordings r where r.id = e.recording_id and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = e.brain_id and b.type <> 'collective'))
    or (recording_in_brain(e.recording_id, e.brain_id) and exists (select 1 from brains b where b.id = e.brain_id and b.type = 'collective')))));--> statement-breakpoint
CREATE POLICY "map_edit_versions_delete" ON "map_edit_versions" AS PERMISSIVE FOR DELETE TO public USING (exists (select 1 from map_edits e where e.id = "map_edit_versions"."edit_id" and can_edit_brain(e.brain_id) and (
    (exists (select 1 from recordings r where r.id = e.recording_id and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = e.brain_id and b.type <> 'collective'))
    or (recording_in_brain(e.recording_id, e.brain_id) and exists (select 1 from brains b where b.id = e.brain_id and b.type = 'collective')))));--> statement-breakpoint
CREATE POLICY "map_edits_read" ON "map_edits" AS PERMISSIVE FOR SELECT TO public USING (exists (select 1 from recordings r where r.id = "map_edits"."recording_id" and r.owner_id = current_setting('app.user_id', true))
    or (can_read_brain("map_edits"."brain_id") and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type = 'collective')));--> statement-breakpoint
CREATE POLICY "map_edits_insert" ON "map_edits" AS PERMISSIVE FOR INSERT TO public WITH CHECK (can_edit_brain("map_edits"."brain_id") and (
    (exists (select 1 from recordings r where r.id = "map_edits"."recording_id" and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type <> 'collective'))
    or (recording_in_brain("map_edits"."recording_id", "map_edits"."brain_id") and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type = 'collective'))));--> statement-breakpoint
CREATE POLICY "map_edits_update" ON "map_edits" AS PERMISSIVE FOR UPDATE TO public USING (can_edit_brain("map_edits"."brain_id") and (
    (exists (select 1 from recordings r where r.id = "map_edits"."recording_id" and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type <> 'collective'))
    or (recording_in_brain("map_edits"."recording_id", "map_edits"."brain_id") and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type = 'collective')))) WITH CHECK (can_edit_brain("map_edits"."brain_id") and (
    (exists (select 1 from recordings r where r.id = "map_edits"."recording_id" and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type <> 'collective'))
    or (recording_in_brain("map_edits"."recording_id", "map_edits"."brain_id") and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type = 'collective'))));--> statement-breakpoint
CREATE POLICY "map_edits_delete" ON "map_edits" AS PERMISSIVE FOR DELETE TO public USING (can_edit_brain("map_edits"."brain_id") and (
    (exists (select 1 from recordings r where r.id = "map_edits"."recording_id" and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type <> 'collective'))
    or (recording_in_brain("map_edits"."recording_id", "map_edits"."brain_id") and exists (select 1 from brains b where b.id = "map_edits"."brain_id" and b.type = 'collective'))));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "map_edits" TO app_user;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "map_edit_versions" TO app_user;
