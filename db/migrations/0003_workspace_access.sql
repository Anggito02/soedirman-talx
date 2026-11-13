ALTER TABLE "workspaces" ADD COLUMN "created_by" text NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "brains_owner_id_idx" ON "brains" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "brains_workspace_id_idx" ON "brains" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "workspace_members_user_id_idx" ON "workspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "workspaces_created_by_idx" ON "workspaces" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "brains" ADD CONSTRAINT "brains_collective_has_workspace" CHECK ((type = 'collective') = (workspace_id is not null));--> statement-breakpoint
CREATE POLICY "workspace_members_add" ON "workspace_members" AS PERMISSIVE FOR INSERT TO public WITH CHECK (is_workspace_admin(workspace_id) or (user_id = current_setting('app.user_id', true) and role = 'admin' and exists (select 1 from workspaces w where w.id = workspace_members.workspace_id and w.created_by = current_setting('app.user_id', true))));--> statement-breakpoint
CREATE POLICY "workspace_members_admin_update" ON "workspace_members" AS PERMISSIVE FOR UPDATE TO public USING (is_workspace_admin(workspace_id)) WITH CHECK (is_workspace_admin(workspace_id));--> statement-breakpoint
CREATE POLICY "workspace_members_remove" ON "workspace_members" AS PERMISSIVE FOR DELETE TO public USING (is_workspace_admin(workspace_id) or user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "workspaces_create" ON "workspaces" AS PERMISSIVE FOR INSERT TO public WITH CHECK (created_by = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "workspaces_admin_update" ON "workspaces" AS PERMISSIVE FOR UPDATE TO public USING (is_workspace_admin(id)) WITH CHECK (is_workspace_admin(id));--> statement-breakpoint
CREATE POLICY "workspaces_admin_delete" ON "workspaces" AS PERMISSIVE FOR DELETE TO public USING (is_workspace_admin(id));--> statement-breakpoint
ALTER POLICY "brains_owner" ON "brains" TO public USING (owner_id = current_setting('app.user_id', true)) WITH CHECK (owner_id = current_setting('app.user_id', true) and (workspace_id is null or is_workspace_member(workspace_id)));--> statement-breakpoint
ALTER POLICY "workspace_members_self_read" ON "workspace_members" TO public USING (is_workspace_member(workspace_id));--> statement-breakpoint
ALTER POLICY "workspaces_member_read" ON "workspaces" TO public USING (created_by = current_setting('app.user_id', true) or is_workspace_member(id));