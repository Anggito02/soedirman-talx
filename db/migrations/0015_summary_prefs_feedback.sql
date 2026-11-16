CREATE TABLE "feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"recording_id" uuid,
	"brain_id" uuid,
	"rating" integer NOT NULL,
	"note" text,
	"prompt_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_rating_valid" CHECK (rating in (-1, 1)),
	CONSTRAINT "feedback_one_target" CHECK ((recording_id is null) <> (brain_id is null))
);
--> statement-breakpoint
ALTER TABLE "feedback" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brains" ADD COLUMN "summary_prefs" jsonb;--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "feedback_owner_recording_idx" ON "feedback" USING btree ("owner_id","recording_id") WHERE recording_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "feedback_owner_brain_idx" ON "feedback" USING btree ("owner_id","brain_id") WHERE brain_id is not null;--> statement-breakpoint
CREATE POLICY "feedback_owner" ON "feedback" AS PERMISSIVE FOR ALL TO public USING (owner_id = current_setting('app.user_id', true)) WITH CHECK (owner_id = current_setting('app.user_id', true)
        and (recording_id is null or exists (select 1 from recordings r where r.id = recording_id and r.owner_id = current_setting('app.user_id', true)))
        and (brain_id is null or exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true))));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback TO app_user;
