ALTER TABLE "salary_plan" ADD COLUMN "contribution_cap_ars" numeric(20, 2);--> statement-breakpoint
ALTER TABLE "salary_plan" ADD COLUMN "contribution_pct" numeric(5, 2) DEFAULT '17' NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_plan" ADD COLUMN "income_tax_ars" numeric(20, 2) DEFAULT '0' NOT NULL;