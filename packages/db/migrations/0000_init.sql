CREATE TABLE "devices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"code" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"posting_version" integer NOT NULL,
	"entry_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"account" text NOT NULL,
	"project_id" uuid,
	"debit" numeric(18, 2) NOT NULL,
	"credit" numeric(18, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_vouchers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"doc_number" text,
	"seq" integer,
	"status" text NOT NULL,
	"doc_date" date NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"cash_account" text NOT NULL,
	"expense_account" text NOT NULL,
	"project_id" uuid,
	"memo" text,
	"quarantine_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "periods" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_quarantine" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"table_name" text NOT NULL,
	"row_id" text NOT NULL,
	"op" text NOT NULL,
	"payload" jsonb NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_entry_id_journal_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "devices_company_code_uq" ON "devices" USING btree ("company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_entries_document_version_uq" ON "journal_entries" USING btree ("document_id","posting_version");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_vouchers_company_doc_number_uq" ON "payment_vouchers" USING btree ("company_id","doc_number");--> statement-breakpoint
CREATE UNIQUE INDEX "periods_company_year_month_uq" ON "periods" USING btree ("company_id","year","month");--> statement-breakpoint
CREATE UNIQUE INDEX "sync_quarantine_dedupe_uq" ON "sync_quarantine" USING btree ("device_id","table_name","row_id","op","reason");