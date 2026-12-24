ALTER TABLE "recordings" ADD COLUMN "client_id" uuid;--> statement-breakpoint
ALTER TABLE "recordings" ADD COLUMN "client_request_id" text;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_client_id_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."api_clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recordings_client_created_idx" ON "recordings" USING btree ("client_id","created_at") WHERE client_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "recordings_client_request_idx" ON "recordings" USING btree ("client_id","client_request_id") WHERE client_request_id is not null;--> statement-breakpoint
-- Sisa jatah rekaman hari ini (WIB) untuk satu aplikasi, dihitung atas semua penggunanya (docs/PLAN.md bagian 41.3).
CREATE OR REPLACE FUNCTION public.api_client_quota_left(cid uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT GREATEST(c.daily_recording_limit - (
    SELECT count(*)::int FROM public.recordings r
    WHERE r.client_id = cid
      AND r.created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta')
  ), 0)
  FROM public.api_clients c WHERE c.id = cid
$$;--> statement-breakpoint
-- Nama aplikasi pembuat rekaman, untuk label sumber di halaman rekaman. Tanpa keterangan lain.
CREATE OR REPLACE FUNCTION public.api_client_name(cid uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.name FROM public.api_clients c WHERE c.id = cid
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.api_client_quota_left(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.api_client_name(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.api_client_quota_left(uuid) TO app_user;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.api_client_name(uuid) TO app_user;
