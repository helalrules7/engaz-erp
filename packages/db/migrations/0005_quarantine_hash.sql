DROP INDEX "sync_quarantine_dedupe_uq";--> statement-breakpoint
ALTER TABLE "sync_quarantine" ADD COLUMN "payload_hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sync_quarantine_dedupe_v2_uq" ON "sync_quarantine" USING btree ("device_id","table_name","row_id","op","reason","payload_hash");