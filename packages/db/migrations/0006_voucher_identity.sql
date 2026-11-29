ALTER TABLE "payment_vouchers" ALTER COLUMN "doc_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ALTER COLUMN "amount" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ALTER COLUMN "cash_account" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ALTER COLUMN "expense_account" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ALTER COLUMN "created_at" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ALTER COLUMN "created_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "cash_box_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "held_status" text;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "rev" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "received_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_status_ck" CHECK ("payment_vouchers"."status" IN ('draft', 'posted', 'discarded', 'quarantined'));--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_complete_ck" CHECK ("payment_vouchers"."status" = 'quarantined' OR ("payment_vouchers"."doc_date" IS NOT NULL AND "payment_vouchers"."amount" IS NOT NULL AND "payment_vouchers"."cash_box_id" IS NOT NULL AND "payment_vouchers"."cash_account" IS NOT NULL AND "payment_vouchers"."expense_account" IS NOT NULL AND "payment_vouchers"."created_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_held_status_ck" CHECK ("payment_vouchers"."held_status" IS NULL OR ("payment_vouchers"."status" = 'quarantined' AND "payment_vouchers"."held_status" IN ('draft', 'posted', 'discarded')));