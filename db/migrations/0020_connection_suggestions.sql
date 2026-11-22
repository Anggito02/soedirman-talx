CREATE TYPE "public"."suggestion_status" AS ENUM('pending', 'accepted', 'rejected');--> statement-breakpoint
CREATE TABLE "link_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"recording_id" uuid NOT NULL,
	"brain_id" uuid NOT NULL,
	"score" real NOT NULL,
	"topic" text NOT NULL,
	"reason" text NOT NULL,
	"status" "suggestion_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "link_suggestions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "recording_embeddings" (
	"recording_id" uuid PRIMARY KEY NOT NULL,
	"embedding" vector(1024) NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recording_embeddings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "link_suggestions" ADD CONSTRAINT "link_suggestions_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_suggestions" ADD CONSTRAINT "link_suggestions_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_suggestions" ADD CONSTRAINT "link_suggestions_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recording_embeddings" ADD CONSTRAINT "recording_embeddings_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "link_suggestions_recording_brain_idx" ON "link_suggestions" USING btree ("recording_id","brain_id");--> statement-breakpoint
CREATE INDEX "link_suggestions_owner_idx" ON "link_suggestions" USING btree ("owner_id","status");--> statement-breakpoint
CREATE POLICY "link_suggestions_owner" ON "link_suggestions" AS PERMISSIVE FOR ALL TO public USING (owner_id = current_setting('app.user_id', true)) WITH CHECK (owner_id = current_setting('app.user_id', true) and exists (select 1 from recordings r where r.id = "link_suggestions"."recording_id" and r.owner_id = current_setting('app.user_id', true)) and can_edit_brain("link_suggestions"."brain_id"));--> statement-breakpoint
CREATE POLICY "recording_embeddings_read" ON "recording_embeddings" AS PERMISSIVE FOR SELECT TO public USING (exists (select 1 from recordings r where r.id = "recording_embeddings"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or recording_shared_with_me("recording_embeddings"."recording_id"));--> statement-breakpoint
CREATE POLICY "recording_embeddings_write" ON "recording_embeddings" AS PERMISSIVE FOR INSERT TO public WITH CHECK (exists (select 1 from recordings r where r.id = "recording_embeddings"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or recording_shared_with_me("recording_embeddings"."recording_id"));--> statement-breakpoint
CREATE POLICY "recording_embeddings_update" ON "recording_embeddings" AS PERMISSIVE FOR UPDATE TO public USING (exists (select 1 from recordings r where r.id = "recording_embeddings"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or recording_shared_with_me("recording_embeddings"."recording_id")) WITH CHECK (exists (select 1 from recordings r where r.id = "recording_embeddings"."recording_id" and r.owner_id = current_setting('app.user_id', true)) or recording_shared_with_me("recording_embeddings"."recording_id"));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recording_embeddings, public.link_suggestions TO app_user;
