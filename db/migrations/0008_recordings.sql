CREATE TYPE "public"."recording_source" AS ENUM('recorded', 'uploaded');--> statement-breakpoint
CREATE TYPE "public"."recording_status" AS ENUM('uploading', 'queued', 'transcribing', 'summarizing', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."session_type" AS ENUM('learning', 'interview', 'meeting', 'other');--> statement-breakpoint
CREATE TABLE "brain_recordings" (
	"brain_id" uuid NOT NULL,
	"recording_id" uuid NOT NULL,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brain_recordings_brain_id_recording_id_pk" PRIMARY KEY("brain_id","recording_id")
);
--> statement-breakpoint
ALTER TABLE "brain_recordings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "extractions" (
	"recording_id" uuid NOT NULL,
	"part_seq" integer NOT NULL,
	"title" text NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer NOT NULL,
	"data" jsonb NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "extractions_recording_id_part_seq_pk" PRIMARY KEY("recording_id","part_seq")
);
--> statement-breakpoint
ALTER TABLE "extractions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "recording_chunks" (
	"recording_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"r2_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer,
	"transcribed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recording_chunks_recording_id_seq_pk" PRIMARY KEY("recording_id","seq")
);
--> statement-breakpoint
ALTER TABLE "recording_chunks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "recordings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"session_type" "session_type" DEFAULT 'other' NOT NULL,
	"source" "recording_source" NOT NULL,
	"language_hint" text,
	"original_filename" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"duration_ms" integer,
	"status" "recording_status" DEFAULT 'uploading' NOT NULL,
	"progress" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recordings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "summaries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recording_id" uuid NOT NULL,
	"brain_id" uuid NOT NULL,
	"layers" jsonb NOT NULL,
	"quality" jsonb,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "summaries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "transcript_segments" (
	"recording_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"chunk_seq" integer NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer NOT NULL,
	"text" text NOT NULL,
	"avg_logprob" real,
	"is_uncertain" boolean DEFAULT false NOT NULL,
	"edited_text" text,
	CONSTRAINT "transcript_segments_recording_id_seq_pk" PRIMARY KEY("recording_id","seq")
);
--> statement-breakpoint
ALTER TABLE "transcript_segments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"recording_id" uuid,
	"stage" text NOT NULL,
	"model" text NOT NULL,
	"neurons" real,
	"input_tokens" integer,
	"output_tokens" integer,
	"audio_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "usage_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brain_recordings" ADD CONSTRAINT "brain_recordings_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brain_recordings" ADD CONSTRAINT "brain_recordings_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brain_recordings" ADD CONSTRAINT "brain_recordings_added_by_profiles_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extractions" ADD CONSTRAINT "extractions_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recording_chunks" ADD CONSTRAINT "recording_chunks_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "summaries" ADD CONSTRAINT "summaries_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "summaries" ADD CONSTRAINT "summaries_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcript_segments" ADD CONSTRAINT "transcript_segments_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_log" ADD CONSTRAINT "usage_log_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_log" ADD CONSTRAINT "usage_log_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "brain_recordings_recording_idx" ON "brain_recordings" USING btree ("recording_id");--> statement-breakpoint
CREATE INDEX "recordings_owner_created_idx" ON "recordings" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "summaries_recording_brain_idx" ON "summaries" USING btree ("recording_id","brain_id");--> statement-breakpoint
CREATE INDEX "usage_log_owner_created_idx" ON "usage_log" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE POLICY "brain_recordings_owner" ON "brain_recordings" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from recordings r where r.id = "brain_recordings"."recording_id" and r.owner_id = current_setting('app.user_id', true))) WITH CHECK (added_by = current_setting('app.user_id', true) and exists (select 1 from recordings r where r.id = "brain_recordings"."recording_id" and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "extractions_owner" ON "extractions" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from recordings r where r.id = "extractions"."recording_id" and r.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from recordings r where r.id = "extractions"."recording_id" and r.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "recording_chunks_owner" ON "recording_chunks" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from recordings r where r.id = "recording_chunks"."recording_id" and r.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from recordings r where r.id = "recording_chunks"."recording_id" and r.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "recordings_owner" ON "recordings" AS PERMISSIVE FOR ALL TO public USING (owner_id = current_setting('app.user_id', true)) WITH CHECK (owner_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "summaries_owner" ON "summaries" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from recordings r where r.id = "summaries"."recording_id" and r.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from recordings r where r.id = "summaries"."recording_id" and r.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "transcript_segments_owner" ON "transcript_segments" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from recordings r where r.id = "transcript_segments"."recording_id" and r.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from recordings r where r.id = "transcript_segments"."recording_id" and r.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "usage_log_owner" ON "usage_log" AS PERMISSIVE FOR ALL TO public USING (owner_id = current_setting('app.user_id', true)) WITH CHECK (owner_id = current_setting('app.user_id', true));--> statement-breakpoint
-- Tabel baru tidak otomatis bisa diakses aplikasi (migrasi 0002): beri hak ke app_user secara eksplisit.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recordings, public.recording_chunks, public.brain_recordings, public.transcript_segments, public.extractions, public.summaries, public.usage_log TO app_user;
