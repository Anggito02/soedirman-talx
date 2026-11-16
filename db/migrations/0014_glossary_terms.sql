CREATE TABLE "glossary_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brain_id" uuid NOT NULL,
	"term" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"meaning" text,
	"language" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "glossary_terms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD CONSTRAINT "glossary_terms_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_terms_brain_term_idx" ON "glossary_terms" USING btree ("brain_id",lower("term"));--> statement-breakpoint
CREATE POLICY "glossary_terms_owner" ON "glossary_terms" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.glossary_terms TO app_user;
