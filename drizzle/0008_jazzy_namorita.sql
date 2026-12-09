CREATE TABLE "earn_deposit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"account_id" uuid NOT NULL,
	"instrument_id" uuid NOT NULL,
	"principal" numeric(20, 8) NOT NULL,
	"rate_pct" numeric(8, 4) NOT NULL,
	"every_days" integer NOT NULL,
	"compound" boolean DEFAULT false NOT NULL,
	"next_payout_date" date NOT NULL,
	"auto_accrue" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "investment_txn" ADD COLUMN "earn_deposit_id" uuid;--> statement-breakpoint
ALTER TABLE "earn_deposit" ADD CONSTRAINT "earn_deposit_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "earn_deposit" ADD CONSTRAINT "earn_deposit_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "earn_deposit" ADD CONSTRAINT "earn_deposit_instrument_id_instrument_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instrument"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_txn" ADD CONSTRAINT "investment_txn_earn_deposit_id_earn_deposit_id_fk" FOREIGN KEY ("earn_deposit_id") REFERENCES "public"."earn_deposit"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_txn" ADD CONSTRAINT "investment_txn_earn_deposit_id_date_unique" UNIQUE("earn_deposit_id","date");