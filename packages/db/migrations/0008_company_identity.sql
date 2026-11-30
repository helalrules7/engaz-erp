ALTER TABLE "companies" ADD COLUMN "name_en" text;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "logo_data_url" text;--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_logo_ck" CHECK ("companies"."logo_data_url" IS NULL OR (length("companies"."logo_data_url") <= 200000 AND "companies"."logo_data_url" ~ '^data:image/(png|jpeg|webp);base64,'));