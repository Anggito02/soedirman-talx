CREATE TYPE "public"."chunk_layout" AS ENUM('standalone', 'stream');--> statement-breakpoint
CREATE TYPE "public"."recap_status" AS ENUM('processing', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "recaps" (
	"recording_id" uuid PRIMARY KEY NOT NULL,
	"status" "recap_status" DEFAULT 'processing' NOT NULL,
	"script" jsonb,
	"r2_key" text,
	"size_bytes" bigint,
	"duration_ms" integer,
	"voice" text,
	"error" text,
	"summary_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recaps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "recording_speakers" (
	"recording_id" uuid NOT NULL,
	"speaker" integer NOT NULL,
	"name" text,
	"summary" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recording_speakers_recording_id_speaker_pk" PRIMARY KEY("recording_id","speaker")
);
--> statement-breakpoint
ALTER TABLE "recording_speakers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "recordings" ADD COLUMN "layout" "chunk_layout" DEFAULT 'standalone' NOT NULL;--> statement-breakpoint
ALTER TABLE "recordings" ADD COLUMN "transcriber" text;--> statement-breakpoint
ALTER TABLE "transcript_segments" ADD COLUMN "speaker" integer;--> statement-breakpoint
ALTER TABLE "recaps" ADD CONSTRAINT "recaps_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recording_speakers" ADD CONSTRAINT "recording_speakers_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "recaps_owner" ON "recaps" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from recordings r where r.id = "recaps"."recording_id" and r.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from recordings r where r.id = "recaps"."recording_id" and r.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "recording_speakers_owner" ON "recording_speakers" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from recordings r where r.id = "recording_speakers"."recording_id" and r.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from recordings r where r.id = "recording_speakers"."recording_id" and r.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recording_speakers, public.recaps TO app_user;
