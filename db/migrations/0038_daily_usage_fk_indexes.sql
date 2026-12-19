CREATE TABLE "daily_usage" (
	"owner_id" text NOT NULL,
	"day" date NOT NULL,
	"recordings" integer DEFAULT 0 NOT NULL,
	"ai_requests" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_usage_owner_id_day_pk" PRIMARY KEY("owner_id","day"),
	CONSTRAINT "daily_usage_counts_valid" CHECK (recordings >= 0 and ai_requests >= 0)
);
--> statement-breakpoint
ALTER TABLE "daily_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP INDEX "concepts_embedding_idx";--> statement-breakpoint
ALTER TABLE "daily_usage" ADD CONSTRAINT "daily_usage_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_recording_idx" ON "feedback" USING btree ("recording_id");--> statement-breakpoint
CREATE INDEX "feedback_brain_idx" ON "feedback" USING btree ("brain_id");--> statement-breakpoint
CREATE INDEX "link_suggestions_brain_idx" ON "link_suggestions" USING btree ("brain_id");--> statement-breakpoint
CREATE INDEX "relations_from_idx" ON "relations" USING btree ("from_concept");--> statement-breakpoint
CREATE INDEX "relations_to_idx" ON "relations" USING btree ("to_concept");--> statement-breakpoint
CREATE INDEX "share_links_brain_idx" ON "share_links" USING btree ("brain_id");--> statement-breakpoint
CREATE INDEX "usage_log_recording_idx" ON "usage_log" USING btree ("recording_id");--> statement-breakpoint
CREATE POLICY "daily_usage_read" ON "daily_usage" AS PERMISSIVE FOR SELECT TO public USING (owner_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "daily_usage_insert" ON "daily_usage" AS PERMISSIVE FOR INSERT TO public WITH CHECK (owner_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "daily_usage_update" ON "daily_usage" AS PERMISSIVE FOR UPDATE TO public USING (owner_id = current_setting('app.user_id', true)) WITH CHECK (owner_id = current_setting('app.user_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "daily_usage" TO app_user;
