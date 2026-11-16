CREATE TABLE "brain_summaries" (
	"brain_id" uuid PRIMARY KEY NOT NULL,
	"status" "recap_status" DEFAULT 'processing' NOT NULL,
	"layers" jsonb,
	"recording_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_at" timestamp with time zone,
	"model" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "brain_summaries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brain_summaries" ADD CONSTRAINT "brain_summaries_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "brain_summaries_owner" ON "brain_summaries" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.brain_summaries TO app_user;
