CREATE TYPE "public"."loan_direction" AS ENUM('borrowed', 'lent');--> statement-breakpoint
ALTER TABLE "debt" RENAME TO "loan";--> statement-breakpoint
ALTER TABLE "debt_payment" RENAME TO "loan_payment";--> statement-breakpoint
ALTER TABLE "loan" RENAME COLUMN "creditor" TO "counterparty";--> statement-breakpoint
ALTER TABLE "loan" RENAME COLUMN "amount" TO "principal";--> statement-breakpoint
ALTER TABLE "loan" RENAME COLUMN "note" TO "notes";--> statement-breakpoint
ALTER TABLE "loan_payment" RENAME COLUMN "debt_id" TO "loan_id";--> statement-breakpoint
ALTER TABLE "loan_payment" RENAME COLUMN "note" TO "notes";--> statement-breakpoint
ALTER TABLE "notification_log" RENAME COLUMN "occurrence_id" TO "bill_occurrence_id";--> statement-breakpoint
ALTER TABLE "notification_log" DROP CONSTRAINT "notification_log_occurrence_id_channel_days_before_unique";--> statement-breakpoint
ALTER TABLE "loan" DROP CONSTRAINT "debt_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "loan_payment" DROP CONSTRAINT "debt_payment_debt_id_debt_id_fk";
--> statement-breakpoint
ALTER TABLE "notification_log" DROP CONSTRAINT "notification_log_occurrence_id_bill_occurrence_id_fk";
--> statement-breakpoint
ALTER TABLE "loan" ADD COLUMN "direction" "loan_direction" DEFAULT 'borrowed' NOT NULL;--> statement-breakpoint
ALTER TABLE "loan" ADD CONSTRAINT "loan_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_payment" ADD CONSTRAINT "loan_payment_loan_id_loan_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."loan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_bill_occurrence_id_bill_occurrence_id_fk" FOREIGN KEY ("bill_occurrence_id") REFERENCES "public"."bill_occurrence"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_bill_occurrence_id_channel_days_before_unique" UNIQUE("bill_occurrence_id","channel","days_before");