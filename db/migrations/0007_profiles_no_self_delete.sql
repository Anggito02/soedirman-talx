DROP POLICY "profiles_self" ON "profiles" CASCADE;--> statement-breakpoint
CREATE POLICY "profiles_self_insert" ON "profiles" AS PERMISSIVE FOR INSERT TO public WITH CHECK (id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "profiles_self_update" ON "profiles" AS PERMISSIVE FOR UPDATE TO public USING (id = current_setting('app.user_id', true)) WITH CHECK (id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "profiles_self" ON "profiles" AS PERMISSIVE FOR SELECT TO public USING (id = current_setting('app.user_id', true));