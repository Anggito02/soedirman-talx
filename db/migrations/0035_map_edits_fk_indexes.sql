-- Indeks FK ke profiles pada tabel suntingan peta (docs/PLAN.md bagian 36). Hanya menambah, aman untuk kode yang sedang
-- berjalan. Tabelnya kecil, jadi CREATE INDEX biasa cukup cepat.
CREATE INDEX "map_edit_versions_saved_by_idx" ON "map_edit_versions" USING btree ("saved_by");--> statement-breakpoint
CREATE INDEX "map_edits_edited_by_idx" ON "map_edits" USING btree ("edited_by");--> statement-breakpoint
CREATE INDEX "map_edits_locked_by_idx" ON "map_edits" USING btree ("locked_by");