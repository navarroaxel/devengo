import type { WidgetPrefs } from "@/lib/schemas/widgets";
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  jsonb,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  type AnyPgColumn,
  index,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Better Auth core tables (user, session, account, verification).
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // Display currency preference for net worth (plan open question 5).
  baseCurrency: text("base_currency").notNull().default("ARS"),
  // Value USD stablecoins at exactly 1 USD instead of their market price.
  stablecoinPeg: boolean("stablecoin_peg").notNull().default(true),
  // Target share (0-100) of assets held in variable income; null = no goal.
  variableIncomeTarget: numeric("variable_income_target", {
    precision: 5,
    scale: 2,
  }),
  // Secret token for the calendar (ICS) feed URL; null until generated.
  icsToken: text("ics_token").unique(),
  // Which tickers and tokens the dashboard cards show; null = the defaults.
  dashboardWidgets: jsonb("dashboard_widgets").$type<WidgetPrefs>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ---- Reference data (Phase 2) ----

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
};

export const currencyKind = pgEnum("currency_kind", [
  "fiat",
  "crypto",
  "stable",
]);
export const rateType = pgEnum("rate_type", [
  "oficial",
  "mep",
  "ccl",
  "blue",
  "crypto",
]);
export const accountType = pgEnum("account_type", [
  "bank",
  "wallet",
  "broker",
  "exchange",
  "cash",
  "credit_card",
]);
export const categoryKind = pgEnum("category_kind", ["expense", "income"]);

// Keyed by code (ARS, USD, BTC...) so other tables reference it readably.
export const currency = pgTable("currency", {
  code: text("code").primaryKey(),
  kind: currencyKind("kind").notNull(),
  decimals: integer("decimals").notNull(),
  ...timestamps,
});

export const fxRate = pgTable(
  "fx_rate",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    date: date("date", { mode: "string" }).notNull(),
    base: text("base")
      .notNull()
      .references(() => currency.code),
    quote: text("quote")
      .notNull()
      .references(() => currency.code),
    rateType: rateType("rate_type").notNull(),
    // Units of `quote` per 1 `base`.
    rate: numeric("rate", { precision: 20, scale: 8 }).notNull(),
    source: text("source").notNull(),
    ...timestamps,
  },
  (t) => [unique().on(t.date, t.base, t.quote, t.rateType)],
);

export const financeAccount = pgTable("finance_account", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  type: accountType("type").notNull(),
  currency: text("currency")
    .notNull()
    .references(() => currency.code),
  institution: text("institution"),
  isActive: boolean("is_active").notNull().default(true),
  // Bookkeeping-only accounts (e.g. invoiced income) hold no money of the user.
  excludeFromNetWorth: boolean("exclude_from_net_worth")
    .notNull()
    .default(false),
  ...timestamps,
});

export const category = pgTable("category", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  nameEn: text("name_en").notNull(),
  nameEs: text("name_es").notNull(),
  kind: categoryKind("kind").notNull(),
  parentId: uuid("parent_id").references((): AnyPgColumn => category.id, {
    onDelete: "set null",
  }),
  color: text("color"),
  icon: text("icon"),
  // Not counted as spending in the yearly estimates: money put into something
  // lasting (building work) or payroll deductions. Named for the first use.
  isInvestment: boolean("is_investment").notNull().default(false),
  ...timestamps,
});

// ---- Transactions (Phase 3) ----

export const importStatus = pgEnum("import_status", [
  "committed",
  "undone",
  "failed",
]);

export const importBatch = pgTable("import_batch", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  source: text("source").notNull(), // sheet | bullmarket | xtb | ...
  filename: text("filename").notNull(),
  rowsTotal: integer("rows_total").notNull(),
  rowsImported: integer("rows_imported").notNull().default(0),
  rowsSkipped: integer("rows_skipped").notNull().default(0),
  status: importStatus("status").notNull().default("committed"),
  ...timestamps,
});

export const transaction = pgTable(
  "transaction",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => financeAccount.id),
    categoryId: uuid("category_id").references(() => category.id, {
      onDelete: "set null",
    }),
    // Signed: expenses negative, income positive.
    amount: numeric("amount", { precision: 20, scale: 8 }).notNull(),
    currency: text("currency")
      .notNull()
      .references(() => currency.code),
    description: text("description").notNull().default(""),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    billOccurrenceId: uuid("bill_occurrence_id").references(
      (): AnyPgColumn => billOccurrence.id,
      { onDelete: "set null" },
    ),
    importBatchId: uuid("import_batch_id").references(() => importBatch.id, {
      onDelete: "set null",
    }),
    // Dedup key for imports.
    externalRef: text("external_ref"),
    // Brings the balance to what the account really holds. It counts for the
    // balance and net worth but is not income or spending, so reports skip it.
    isAdjustment: boolean("is_adjustment").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique().on(t.userId, t.externalRef),
    index("transaction_user_date_idx").on(t.userId, t.date),
  ],
);

export const transfer = pgTable("transfer", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  fromTransactionId: uuid("from_transaction_id")
    .notNull()
    .references(() => transaction.id, { onDelete: "cascade" }),
  toTransactionId: uuid("to_transaction_id")
    .notNull()
    .references(() => transaction.id, { onDelete: "cascade" }),
  ...timestamps,
});

// ---- Bills / vencimientos (Phase 4) ----

export const recurrenceType = pgEnum("recurrence_type", [
  "monthly",
  "every_n_months",
  "yearly",
  "rrule",
]);
export const occurrenceStatus = pgEnum("occurrence_status", [
  "upcoming",
  "due",
  "paid",
  "skipped",
]);

export const bill = pgTable("bill", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  categoryId: uuid("category_id").references(() => category.id, {
    onDelete: "set null",
  }),
  // Default payer account.
  accountId: uuid("account_id").references(() => financeAccount.id, {
    onDelete: "set null",
  }),
  currency: text("currency")
    .notNull()
    .references(() => currency.code),
  // Null for bills that vary (card statements).
  expectedAmount: numeric("expected_amount", { precision: 20, scale: 8 }),
  recurrence: recurrenceType("recurrence").notNull(),
  // First due date. Later dates keep its day of month (clamped to month end).
  startDate: date("start_date", { mode: "string" }).notNull(),
  intervalMonths: integer("interval_months").notNull().default(1),
  rrule: text("rrule"),
  remindDaysBefore: integer("remind_days_before")
    .array()
    .notNull()
    .default(sql`'{5,1}'::integer[]`),
  isActive: boolean("is_active").notNull().default(true),
  // A due date on a weekend or holiday moves to the next business day (AFIP, banks).
  rollToBusinessDay: boolean("roll_to_business_day").notNull().default(false),
  notes: text("notes"),
  ...timestamps,
});

export const billOccurrence = pgTable(
  "bill_occurrence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    billId: uuid("bill_id")
      .notNull()
      .references(() => bill.id, { onDelete: "cascade" }),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    // The date the recurrence generated, kept when the user moves `dueDate`
    // (card due days change every month). Null while they are the same.
    // Generation skips dates found here so a moved cuota is not recreated.
    scheduledDate: date("scheduled_date", { mode: "string" }),
    // Actual amount; null until known.
    amount: numeric("amount", { precision: 20, scale: 8 }),
    status: occurrenceStatus("status").notNull().default("upcoming"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    transactionId: uuid("transaction_id").references(
      (): AnyPgColumn => transaction.id,
      { onDelete: "set null" },
    ),
    ...timestamps,
  },
  // One occurrence per bill and date makes generation idempotent. The second
  // key is the recurrence slot: a moved cuota still owns its generated date,
  // so a racing generation cannot insert a duplicate of it.
  (t) => [
    unique().on(t.billId, t.dueDate),
    uniqueIndex("bill_occurrence_slot_idx").on(
      t.billId,
      sql`coalesce(${t.scheduledDate}, ${t.dueDate})`,
    ),
    index("bill_occurrence_due_idx").on(t.userId, t.dueDate),
  ],
);

export const notificationLog = pgTable(
  "notification_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    billOccurrenceId: uuid("bill_occurrence_id")
      .notNull()
      .references(() => billOccurrence.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(), // email | telegram
    daysBefore: integer("days_before").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.billOccurrenceId, t.channel, t.daysBefore)],
);

// ---- Investments (Phase 5) ----

export const instrumentType = pgEnum("instrument_type", [
  "stock",
  "cedear",
  "bond",
  "lecap",
  "boncap",
  "on",
  "fci",
  "etf",
  "crypto",
  "stablecoin",
]);
export const investmentTxnType = pgEnum("investment_txn_type", [
  "buy",
  "sell",
  "dividend",
  "coupon",
  "amortization",
  "interest",
  "fee",
  "deposit",
  "withdrawal",
]);

export const instrument = pgTable(
  "instrument",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    name: text("name").notNull(),
    type: instrumentType("type").notNull(),
    // Currency the instrument is quoted and traded in (AL30 = ARS, AL30D = USD).
    currency: text("currency")
      .notNull()
      .references(() => currency.code),
    market: text("market").notNull(), // BYMA | NYSE | NASDAQ | CRYPTO ...
    // Quotes are per this many units: bonds, LECAPs and ONs quote per 100 nominal.
    priceDivisor: integer("price_divisor").notNull().default(1),
    // Per-provider tickers: { yahoo?: string, data912?: { kind, symbol } }.
    providerSymbols: jsonb("provider_symbols").notNull().default({}),
    // Maturity, coupon, CER-linked, etc.
    metadata: jsonb("metadata").notNull().default({}),
    ...timestamps,
  },
  (t) => [unique().on(t.userId, t.symbol)],
);

export const investmentTxn = pgTable(
  "investment_txn",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => financeAccount.id),
    // Null for cash-only rows (deposit, withdrawal, account fees).
    instrumentId: uuid("instrument_id").references(() => instrument.id),
    date: date("date", { mode: "string" }).notNull(),
    type: investmentTxnType("type").notNull(),
    // buy/sell only: units traded and quoted price (per priceDivisor units).
    quantity: numeric("quantity", { precision: 20, scale: 8 }),
    price: numeric("price", { precision: 20, scale: 8 }),
    fees: numeric("fees", { precision: 20, scale: 8 }).notNull().default("0"),
    // Signed cash effect on the account, fees included. Derived on write.
    amount: numeric("amount", { precision: 20, scale: 8 }).notNull(),
    currency: text("currency")
      .notNull()
      .references(() => currency.code),
    externalRef: text("external_ref"),
    importBatchId: uuid("import_batch_id").references(() => importBatch.id, {
      onDelete: "set null",
    }),
    // Set on interest rows created by an earn deposit's schedule.
    earnDepositId: uuid("earn_deposit_id").references(
      (): AnyPgColumn => earnDeposit.id,
      { onDelete: "set null" },
    ),
    ...timestamps,
  },
  (t) => [
    unique().on(t.userId, t.externalRef),
    // One automatic payout per deposit per date makes accrual idempotent.
    unique().on(t.earnDepositId, t.date),
    index("investment_txn_user_date_idx").on(t.userId, t.date),
  ],
);

export const price = pgTable(
  "price",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instrument.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    close: numeric("close", { precision: 20, scale: 8 }).notNull(),
    currency: text("currency")
      .notNull()
      .references(() => currency.code),
    source: text("source").notNull(),
    ...timestamps,
  },
  (t) => [unique().on(t.instrumentId, t.date, t.source)],
);

// Adjusted closes of a benchmark ticker (SPY), kept whole in one row. Yahoo
// rescales the entire adjusted history at every dividend, so the series is
// always replaced as a block, never appended to.
export const benchmarkSeries = pgTable("benchmark_series", {
  symbol: text("symbol").primaryKey(),
  // First date the series was asked to cover.
  fromDate: date("from_date", { mode: "string" }).notNull(),
  // Business date of the last successful fetch.
  fetchedOn: date("fetched_on", { mode: "string" }).notNull(),
  closes: jsonb("closes").$type<{ date: string; close: string }[]>().notNull(),
  // Claim on the next refresh: set when one starts (so only one request at a
  // time downloads) and left in place when it fails (so a Yahoo outage is not
  // retried on every view). Cleared when a refresh succeeds.
  retryAfter: timestamp("retry_after", { withTimezone: true }),
  ...timestamps,
});

// ---- Net worth (Phase 7) ----

export const netWorthSnapshot = pgTable(
  "net_worth_snapshot",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    totalArs: numeric("total_ars", { precision: 24, scale: 8 }).notNull(),
    totalUsdMep: numeric("total_usd_mep", {
      precision: 24,
      scale: 8,
    }).notNull(),
    // { byAccount, byType, byCurrency, unconverted, unpriced } in both currencies.
    breakdown: jsonb("breakdown").notNull().default({}),
    ...timestamps,
  },
  (t) => [unique().on(t.userId, t.date)],
);

// ---- Earn deposits (fixed-rate / staking products paid in kind) ----

export const earnDeposit = pgTable("earn_deposit", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => financeAccount.id),
  instrumentId: uuid("instrument_id")
    .notNull()
    .references(() => instrument.id),
  // Units the interest is computed on. The deposit itself is a normal buy.
  principal: numeric("principal", { precision: 20, scale: 8 }).notNull(),
  ratePct: numeric("rate_pct", { precision: 8, scale: 4 }).notNull(),
  everyDays: integer("every_days").notNull(),
  compound: boolean("compound").notNull().default(false),
  nextPayoutDate: date("next_payout_date", { mode: "string" }).notNull(),
  // Fixed terms without auto-renew stop paying after this date.
  endDate: date("end_date", { mode: "string" }),
  autoAccrue: boolean("auto_accrue").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes"),
  ...timestamps,
});

// Payment schedule of a bond or ON, per 100 nominal (the "factsheet"). Rows
// are entered by hand from the issuer's terms; nothing is auto-recorded.
export const bondCashflow = pgTable(
  "bond_cashflow",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instrument.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    interestPer100: numeric("interest_per_100", { precision: 20, scale: 8 })
      .notNull()
      .default("0"),
    amortizationPer100: numeric("amortization_per_100", {
      precision: 20,
      scale: 8,
    })
      .notNull()
      .default("0"),
    // Outstanding nominal (% of the original) after this payment.
    residualPct: numeric("residual_pct", { precision: 8, scale: 4 }),
  },
  (t) => [unique().on(t.instrumentId, t.date)],
);

// A salary paid in ARS but agreed in USD. The employer converts it with the
// average BNA buy quote of the 16th..15th window; payday is the last business day.
export const salaryPlan = pgTable("salary_plan", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  grossUsd: numeric("gross_usd", { precision: 20, scale: 8 }).notNull(),
  // Bookkeeping account the income is recorded in.
  accountId: uuid("account_id")
    .notNull()
    .references(() => financeAccount.id),
  categoryId: uuid("category_id").references(() => category.id, {
    onDelete: "set null",
  }),
  // First pay month (YYYY-MM) the automation creates; earlier months are manual.
  startMonth: text("start_month").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  // Payroll rules to estimate the net pay (see lib/salary.ts `payroll`).
  contributionCapArs: numeric("contribution_cap_ars", {
    precision: 20,
    scale: 2,
  }),
  contributionPct: numeric("contribution_pct", { precision: 5, scale: 2 })
    .notNull()
    .default("17"),
  incomeTaxArs: numeric("income_tax_ars", { precision: 20, scale: 2 })
    .notNull()
    .default("0"),
  ...timestamps,
});

// A fixed monthly invoice priced in units whose ARS value changes (e.g. URS).
// The automation uses the current unit value, which the user keeps up to date.
export const invoicePlan = pgTable("invoice_plan", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  unitName: text("unit_name").notNull(),
  units: numeric("units", { precision: 20, scale: 8 }).notNull(),
  unitValueArs: numeric("unit_value_ars", {
    precision: 20,
    scale: 8,
  }).notNull(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => financeAccount.id),
  categoryId: uuid("category_id").references(() => category.id, {
    onDelete: "set null",
  }),
  // Prefix of the transaction external_ref, so imported history is not duplicated.
  refPrefix: text("ref_prefix").notNull(),
  startMonth: text("start_month").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

// ---- Money lent to / borrowed from people ----
// Deliberately light: one figure per counterparty and a list of payments. Where
// the money came from is not tracked. A borrowed loan counts in net worth as a
// negative amount, a lent one as a positive one; "payments" on a lent loan are
// collections.
export const loanDirection = pgEnum("loan_direction", ["borrowed", "lent"]);
export const loan = pgTable("loan", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  // Who the user owes (borrowed) or who owes the user (lent).
  counterparty: text("counterparty").notNull(),
  direction: loanDirection("direction").notNull().default("borrowed"),
  currency: text("currency").notNull(),
  principal: numeric("principal", { precision: 20, scale: 8 }).notNull(),
  date: date("date", { mode: "string" }).notNull(),
  notes: text("notes").notNull().default(""),
  ...timestamps,
});
export const loanPayment = pgTable("loan_payment", {
  id: uuid("id").primaryKey().defaultRandom(),
  loanId: uuid("loan_id")
    .notNull()
    .references(() => loan.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  amount: numeric("amount", { precision: 20, scale: 8 }).notNull(),
  notes: text("notes").notNull().default(""),
  ...timestamps,
});
