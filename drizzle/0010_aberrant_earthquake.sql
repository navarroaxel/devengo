CREATE TABLE "bond_cashflow" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"instrument_id" uuid NOT NULL,
	"date" date NOT NULL,
	"interest_per_100" numeric(20, 8) DEFAULT '0' NOT NULL,
	"amortization_per_100" numeric(20, 8) DEFAULT '0' NOT NULL,
	"residual_pct" numeric(8, 4),
	CONSTRAINT "bond_cashflow_instrument_id_date_unique" UNIQUE("instrument_id","date")
);
--> statement-breakpoint
ALTER TABLE "bond_cashflow" ADD CONSTRAINT "bond_cashflow_instrument_id_instrument_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instrument"("id") ON DELETE cascade ON UPDATE no action;