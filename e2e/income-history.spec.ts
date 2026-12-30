import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

// First day of the month `back` months ago, in the business timezone.
function monthStart(back: number) {
  const now = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
  const [y, m] = now.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - back, 1));
  return d.toISOString().slice(0, 10);
}

// Every payment is converted at the MEP of its date, so a fresh CI database
// needs a rate on or before the oldest fixture. It is seeded once, long ago and
// left in place: other specs read the latest rate too, and deleting it here
// could pull it from under a spec running in parallel.
async function ensureOldMepRate() {
  const [have] = await query(
    `select id from fx_rate where base='USD' and quote='ARS' and rate_type='mep' and date <= $1 limit 1`,
    [monthStart(9)],
  );
  if (have) return;
  await query(
    `insert into fx_rate(date,base,quote,rate_type,rate,source) values($1,'USD','ARS','mep',1200,'e2e') on conflict do nothing`,
    [monthStart(10)],
  );
}

async function seedIncome(
  invoices: (readonly [number, string])[] = [
    [0, "1000"],
    [1, "3000"],
    [9, "5000"],
  ],
) {
  const account = randomUUID();
  const category = randomUUID();
  await query(
    `insert into finance_account(id,user_id,name,type,currency) values($1,$2,'E2E Billing','bank','ARS')`,
    [account, u.id],
  );
  await query(
    `insert into category(id,user_id,name_en,name_es,kind) values($1,$2,'E2E Billing','E2E Facturación','income')`,
    [category, u.id],
  );
  for (const [back, amount] of invoices)
    await query(
      `insert into transaction(user_id,account_id,category_id,date,amount,currency,description) values($1,$2,$3,$4,$5,'ARS','E2E invoice')`,
      [u.id, account, category, monthStart(back), amount],
    );
  return { account, category };
}

test("the income history lists the real months and widens with the range", async ({
  page,
}) => {
  await seedIncome();
  // Dated tomorrow: not received yet, so it must not count this month.
  await query(
    `insert into transaction(user_id,account_id,category_id,date,amount,currency,description)
     select $1, account_id, category_id, (current_date + 1), '9000', 'ARS', 'E2E future invoice'
     from transaction where user_id=$1 limit 1`,
    [u.id],
  );
  await ensureOldMepRate();
  await page.goto("/en/income?cur=ars");
  const history = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Income history" }) });
  const rows = history.locator("tbody tr");

  // Six closed months plus the current one: the 9-month-old invoice is out.
  await expect(rows).toHaveCount(7);
  await expect(rows.first()).toContainText("so far");
  await expect(rows.first()).toContainText("1,000");
  await expect(rows.nth(1)).toContainText("3,000");
  await expect(history).not.toContainText("5,000");

  await page.evaluate(() => {
    (window as unknown as { __kept: boolean }).__kept = true;
  });
  await history.getByRole("button", { name: "12 months" }).click();
  // No empty months before the first income: 9 months back + the current one.
  await expect(rows).toHaveCount(10);
  await expect(history).toContainText("5,000");
  // Totals count closed months only (the current month is still partial).
  await expect(history.locator("tfoot")).toContainText("8,000");

  await history.getByRole("button", { name: "All" }).click();
  await expect(rows).toHaveCount(10);
  // The switch filters in the browser: same page, no navigation.
  await expect(page).not.toHaveURL(/range=/);
  expect(
    await page.evaluate(
      () => (window as unknown as { __kept?: boolean }).__kept,
    ),
  ).toBe(true);
});

test("All starts at the first income, not at the chart's six-month padding", async ({
  page,
}) => {
  await seedIncome([[1, "600"]]);
  await ensureOldMepRate();
  await page.goto("/en/income?cur=ars");
  const history = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Income history" }) });
  await history.getByRole("button", { name: "All" }).click();
  // Last month plus the current one; the average is that one month's 600.
  await expect(history.locator("tbody tr")).toHaveCount(2);
  await expect(history.locator("tfoot")).toContainText("600");
  // No recorded pay yet: the note says the salary uses the MEP, not "the last pay".
  // The rate is formatted for the locale (1,653), not printed raw (1653).
  const note = page.getByText("until a pay is recorded");
  await expect(note).toBeVisible();
  await expect(note).toContainText(/\d,\d{3} ARS\/USD/);
});

// "Jan 27" for the month `ahead` months from the current one, as the page prints it.
function monthLabel(ahead: number) {
  const [y, m] = monthStart(0).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + ahead, 1)).toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

async function firstProjectedMonth(
  page: import("@playwright/test").Page,
  received: string,
) {
  const { account, category } = await seedIncome([[0, received]]);
  // Plan: one unit of 1,000 a month, from the current month.
  await query(
    `insert into invoice_plan(user_id,name,unit_name,units,unit_value_ars,account_id,category_id,ref_prefix,start_month) values($1,'E2E plan','unit','1','1000',$2,$3,'e2e',$4)`,
    [u.id, account, category, monthStart(0).slice(0, 7)],
  );
  await ensureOldMepRate();
  await page.goto("/en/income?cur=ars");
  const projection = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Projection by month" }),
  });
  return projection.locator("tbody tr").first().locator("td").first();
}

test("the projection starts next month once the invoice of this month is in", async ({
  page,
}) => {
  await expect(await firstProjectedMonth(page, "1000")).toHaveText(
    monthLabel(1),
  );
});

test("the projection keeps this month while the invoice is incomplete", async ({
  page,
}) => {
  await expect(await firstProjectedMonth(page, "400")).toHaveText(
    monthLabel(0),
  );
});
