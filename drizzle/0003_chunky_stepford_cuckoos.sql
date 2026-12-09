CREATE TYPE "public"."occurrence_status" AS ENUM('upcoming', 'due', 'paid', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."recurrence_type" AS ENUM('monthly', 'every_n_months', 'yearly', 'rrule');--> statement-breakpoint
CREATE TABLE "bill" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"category_id" uuid,
	"account_id" uuid,
	"currency" text NOT NULL,
	"expected_amount" numeric(20, 8),
	"recurrence" "recurrence_type" NOT NULL,
	"start_date" date NOT NULL,
	"interval_months" integer DEFAULT 1 NOT NULL,
	"rrule" text,
	"remind_days_before" integer[] DEFAULT '{5,1}'::integer[] NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bill_occurrence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"bill_id" uuid NOT NULL,
	"due_date" date NOT NULL,
	"amount" numeric(20, 8),
	"status" "occurrence_status" DEFAULT 'upcoming' NOT NULL,
	"paid_at" timestamp with time zone,
	"transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bill_occurrence_bill_id_due_date_unique" UNIQUE("bill_id","due_date")
);
--> statement-breakpoint
CREATE TABLE "notification_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"days_before" integer NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_log_occurrence_id_channel_days_before_unique" UNIQUE("occurrence_id","channel","days_before")
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "ics_token" text;--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_currency_currency_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currency"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_occurrence" ADD CONSTRAINT "bill_occurrence_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_occurrence" ADD CONSTRAINT "bill_occurrence_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_occurrence" ADD CONSTRAINT "bill_occurrence_transaction_id_transaction_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transaction"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_occurrence_id_bill_occurrence_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."bill_occurrence"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_occurrence_due_idx" ON "bill_occurrence" USING btree ("user_id","due_date");--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_bill_occurrence_id_bill_occurrence_id_fk" FOREIGN KEY ("bill_occurrence_id") REFERENCES "public"."bill_occurrence"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_ics_token_unique" UNIQUE("ics_token");