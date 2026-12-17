CREATE TABLE "benchmark_series" (
	"symbol" text PRIMARY KEY NOT NULL,
	"from_date" date NOT NULL,
	"fetched_on" date NOT NULL,
	"closes" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
