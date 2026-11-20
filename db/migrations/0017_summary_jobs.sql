CREATE TABLE "summary_jobs" (
	"recording_id" uuid NOT NULL,
	"brain_id" uuid NOT NULL,
	"status" "recap_status" DEFAULT 'processing' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "summary_jobs_recording_id_brain_id_pk" PRIMARY KEY("recording_id","brain_id")
);
--> statement-breakpoint
ALTER TABLE "summary_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "summary_jobs" ADD CONSTRAINT "summary_jobs_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "summary_jobs" ADD CONSTRAINT "summary_jobs_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "summary_jobs_brain_idx" ON "summary_jobs" USING btree ("brain_id");--> statement-breakpoint
CREATE POLICY "summary_jobs_owner" ON "summary_jobs" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from recordings r where r.id = "summary_jobs"."recording_id" and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from recordings r where r.id = "summary_jobs"."recording_id" and r.owner_id = current_setting('app.user_id', true)) and exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.summary_jobs TO app_user;
