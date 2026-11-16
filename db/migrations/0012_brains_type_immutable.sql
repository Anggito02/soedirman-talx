-- Jenis brain tidak boleh berubah. Tanpa ini pemilik bisa mengubah Main Brain menjadi "private"
-- lalu menghapusnya, melewati kebijakan brains_main_not_deletable.
CREATE OR REPLACE FUNCTION brains_type_immutable() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.type IS DISTINCT FROM OLD.type THEN
    RAISE EXCEPTION 'Jenis brain tidak bisa diubah' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER brains_type_immutable BEFORE UPDATE ON "brains" FOR EACH ROW EXECUTE FUNCTION brains_type_immutable();
