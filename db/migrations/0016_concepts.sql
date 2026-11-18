-- pgvector untuk embedding konsep (docs/PLAN.md bagian 4 dan 8 tahap 5).
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "concept_recordings" (
	"concept_id" uuid NOT NULL,
	"recording_id" uuid NOT NULL,
	CONSTRAINT "concept_recordings_concept_id_recording_id_pk" PRIMARY KEY("concept_id","recording_id")
);
--> statement-breakpoint
ALTER TABLE "concept_recordings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "concepts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brain_id" uuid NOT NULL,
	"name" text NOT NULL,
	"definition" text DEFAULT '' NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"embedding" vector(1024),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "concepts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "relations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brain_id" uuid NOT NULL,
	"from_concept" uuid NOT NULL,
	"to_concept" uuid NOT NULL,
	"label" text NOT NULL,
	"support" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "relations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "concept_recordings" ADD CONSTRAINT "concept_recordings_concept_id_concepts_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."concepts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "concept_recordings" ADD CONSTRAINT "concept_recordings_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "concepts" ADD CONSTRAINT "concepts_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relations" ADD CONSTRAINT "relations_brain_id_brains_id_fk" FOREIGN KEY ("brain_id") REFERENCES "public"."brains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relations" ADD CONSTRAINT "relations_from_concept_concepts_id_fk" FOREIGN KEY ("from_concept") REFERENCES "public"."concepts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relations" ADD CONSTRAINT "relations_to_concept_concepts_id_fk" FOREIGN KEY ("to_concept") REFERENCES "public"."concepts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "concept_recordings_recording_idx" ON "concept_recordings" USING btree ("recording_id");--> statement-breakpoint
CREATE UNIQUE INDEX "concepts_brain_name_idx" ON "concepts" USING btree ("brain_id",lower("name"));--> statement-breakpoint
CREATE INDEX "concepts_embedding_idx" ON "concepts" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "relations_unique_idx" ON "relations" USING btree ("brain_id","from_concept","to_concept",lower("label"));--> statement-breakpoint
CREATE INDEX "relations_brain_idx" ON "relations" USING btree ("brain_id");--> statement-breakpoint
CREATE POLICY "concept_recordings_owner" ON "concept_recordings" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from concepts c join brains b on b.id = c.brain_id
                         where c.id = concept_id and b.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from concepts c join brains b on b.id = c.brain_id
                             where c.id = concept_id and b.owner_id = current_setting('app.user_id', true))
                     and exists (select 1 from recordings r where r.id = "concept_recordings"."recording_id" and r.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "concepts_owner" ON "concepts" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "relations_owner" ON "relations" AS PERMISSIVE FOR ALL TO public USING (exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true))) WITH CHECK (exists (select 1 from brains b where b.id = brain_id and b.owner_id = current_setting('app.user_id', true))
        and exists (select 1 from concepts c where c.id = from_concept and c.brain_id = relations.brain_id)
        and exists (select 1 from concepts c where c.id = to_concept and c.brain_id = relations.brain_id));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.concepts, public.concept_recordings, public.relations TO app_user;
