-- A14: M0 spike rows carry text user ids from the old dev token route; M1a starts from real users.
DELETE FROM refresh_sessions;--> statement-breakpoint
DELETE FROM journal_lines;--> statement-breakpoint
DELETE FROM journal_entries;--> statement-breakpoint
DELETE FROM payment_vouchers;--> statement-breakpoint
DELETE FROM sync_quarantine;--> statement-breakpoint
UPDATE cash_boxes SET owner_device_id = NULL, owner_user_id = NULL;--> statement-breakpoint
UPDATE warehouses SET owner_device_id = NULL, owner_user_id = NULL;--> statement-breakpoint
DELETE FROM devices;--> statement-breakpoint
ALTER TABLE "devices" ALTER COLUMN "user_id" SET DATA TYPE uuid USING "user_id"::uuid;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "revoked_reason" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "wipe_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
