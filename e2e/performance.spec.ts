import { expect, test, type Page } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

test("performance: portfolio against the index over time, with the table rows", async ({
  context,
  page,
}) => {
  const user = await loginAsTestUser(context);
  try {
    const mk = async (sym: string, type: string, div = 1) =>
      (
        await query<{ id: string }>(
          `insert into instrument(user_id,symbol,name,type,currency,market,price_divisor) values($1,$2,$2,$3,'USD','X',$4) returning id`,
          [user.id, sym, type, div],
        )
      )[0].id;
    const stock = await mk("E2ESTK", "stock");
    const bond = await mk("E2EBD", "bond", 100);
    const buy = (i: string, date: string, qty: number, px: number, div = 1) =>
      query(
        `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,$4,'buy',$5,$6,0,$7,'USD')`,
        [user.id, user.accountId, i, date, qty, px, -(qty * px) / div],
      );
    await buy(stock, "2026-03-10", 10, 100);
    await buy(bond, "2026-05-10", 1000, 90, 100);
    await query(
      `insert into price(instrument_id,date,close,currency,source) values($1,'2026-12-17',130,'USD','e2e-tmp'),($2,'2026-12-17',95,'USD','e2e-tmp')`,
      [stock, bond],
    );
    // Always upcoming, whatever day the suite runs.
    const due = new Date(Date.now() + 400 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await query(
      `insert into bond_cashflow(instrument_id,date,interest_per_100,amortization_per_100) values($1,$2,2.5,100)`,
      [bond, due],
    );
    await page.goto("/en/investments/performance");
    await expect(
      page.getByRole("heading", {
        name: /portfolio and the S&P 500 over time/,
      }),
    ).toBeVisible();
    await expect(page.getByRole("img", { name: /Net invested/ })).toBeVisible();
    // The chart can be narrowed to either side of variable vs fixed income.
    await page.getByRole("button", { name: "Fixed income" }).click();
    await expect(
      page.getByRole("img", { name: /over time, Fixed income:/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Variable income" }).click();
    await expect(
      page.getByRole("img", { name: /over time, Variable income:/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "All", exact: true }).click();
    // Variable and fixed income, and the bond held to maturity.
    for (const row of [
      "Variable income",
      "Fixed income",
      "Fixed income to maturity",
    ])
      await expect(
        page.getByRole("cell", { name: row, exact: true }),
      ).toBeVisible();
  } finally {
    await user.cleanup();
  }
});

// The stored benchmark series is one global row (SPY): these tests swap it for
// their own and put the real one back. None of them may reach Yahoo, which is
// what they check: a view that should not download leaves the row untouched.
type SeriesRow = {
  symbol: string;
  from_date: string;
  fetched_on: string;
  closes: unknown;
  retry_after: string | null;
  created_at: string;
  updated_at: string;
};

async function withBenchmarkRow(
  fixture: Omit<SeriesRow, "symbol" | "created_at" | "updated_at">,
  run: (readRow: () => Promise<Record<string, string | null>>) => Promise<void>,
) {
  const saved = (
    await query<SeriesRow>(
      `select symbol, from_date::text, fetched_on::text, closes, retry_after::text, created_at::text, updated_at::text from benchmark_series where symbol='SPY'`,
      [],
    )
  )[0];
  // Inside the try: if the fixture cannot be inserted, the real row still
  // goes back.
  try {
    await query(`delete from benchmark_series where symbol='SPY'`, []);
    await query(
      `insert into benchmark_series(symbol,from_date,fetched_on,closes,retry_after) values('SPY',$1,$2,$3::jsonb,$4)`,
      [
        fixture.from_date,
        fixture.fetched_on,
        JSON.stringify(fixture.closes),
        fixture.retry_after,
      ],
    );
    await run(async () => {
      const [r] = await query<Record<string, string | null>>(
        `select fetched_on::text f, retry_after::text r, updated_at::text u, jsonb_array_length(closes)::text n from benchmark_series where symbol='SPY'`,
        [],
      );
      return r;
    });
  } finally {
    await query(`delete from benchmark_series where symbol='SPY'`, []);
    if (saved)
      await query(
        `insert into benchmark_series(symbol,from_date,fetched_on,closes,retry_after,created_at,updated_at) values('SPY',$1,$2,$3::jsonb,$4,$5,$6)`,
        [
          saved.from_date,
          saved.fetched_on,
          JSON.stringify(saved.closes),
          saved.retry_after,
          saved.created_at,
          saved.updated_at,
        ],
      );
  }
}

const businessToday = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
const dayOffset = (days: number) =>
  new Date(Date.parse(`${businessToday()}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

async function seedPerformanceUser(user: TestUser) {
  const stock = (
    await query<{ id: string }>(
      `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2EBM','E2EBM','stock','USD','X') returning id`,
      [user.id],
    )
  )[0].id;
  await query(
    `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,$4,'buy',10,100,0,-1000,'USD')`,
    [user.id, user.accountId, stock, dayOffset(-60)],
  );
  await query(
    `insert into price(instrument_id,date,close,currency,source) values($1,$2,130,'USD','e2e-tmp')`,
    [stock, businessToday()],
  );
}

const SERIES = [
  { date: dayOffset(-60), close: "400" },
  { date: dayOffset(-30), close: "410" },
  { date: businessToday(), close: "420" },
];

test.describe("benchmark series store", () => {
  // The row is shared by every session on this database for the length of a
  // test, and a hard kill mid-run would leave the fixture in its place: only
  // ever do that on a local database, never a shared or remote one.
  test.skip(
    !/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? ""),
    "replaces the global SPY row: needs a local database",
  );

  const view = async (page: Page) => {
    await page.goto("/en/investments/performance");
    await expect(
      page.getByRole("heading", {
        name: /portfolio and the S&P 500 over time/,
      }),
    ).toBeVisible();
  };

  test("a series fetched today is served without downloading", async ({
    context,
    page,
  }) => {
    const user = await loginAsTestUser(context);
    try {
      await seedPerformanceUser(user);
      await withBenchmarkRow(
        {
          from_date: "2015-01-01",
          fetched_on: businessToday(),
          closes: SERIES,
          retry_after: null,
        },
        async (readRow) => {
          const before = await readRow();
          await view(page);
          // Three closes: a download would have replaced them with years.
          expect(await readRow()).toEqual(before);
          expect(before.n).toBe("3");
        },
      );
    } finally {
      await user.cleanup();
    }
  });

  test("a stale series under a live claim is served, not refreshed", async ({
    context,
    page,
  }) => {
    const user = await loginAsTestUser(context);
    try {
      await seedPerformanceUser(user);
      await withBenchmarkRow(
        {
          from_date: "2015-01-01",
          fetched_on: dayOffset(-1),
          closes: SERIES,
          retry_after: new Date(Date.now() + 5 * 60_000).toISOString(),
        },
        async (readRow) => {
          const before = await readRow();
          await view(page);
          expect(await readRow()).toEqual(before);
        },
      );
    } finally {
      await user.cleanup();
    }
  });

  test("an empty placeholder holding the claim is left alone", async ({
    context,
    page,
  }) => {
    const user = await loginAsTestUser(context);
    try {
      await seedPerformanceUser(user);
      await withBenchmarkRow(
        {
          from_date: "2015-01-01",
          fetched_on: "1970-01-01",
          closes: [],
          retry_after: new Date(Date.now() + 5 * 60_000).toISOString(),
        },
        async (readRow) => {
          const before = await readRow();
          // The page renders with no comparison rather than failing.
          await view(page);
          expect(await readRow()).toEqual(before);
          expect(before.n).toBe("0");
        },
      );
    } finally {
      await user.cleanup();
    }
  });
});
