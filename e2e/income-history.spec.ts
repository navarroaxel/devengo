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

const businessToday = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

// The page converts USD to ARS unguarded, and a fresh CI database has no MEP
// rate: seed one for the test and remove only that one afterwards.
async function withMepRate(run: () => Promise<void>) {
  const [have] = await query(
    `select id from fx_rate where base='USD' and quote='ARS' and rate_type='mep' and date <= $1 limit 1`,
    [businessToday()],
  );
  let seeded: string | undefined;
  try {
    if (!have) {
      [{ id: seeded }] = await query<{ id: string }>(
        `insert into fx_rate(date,base,quote,rate_type,rate,source) values($1,'USD','ARS','mep',1200,'e2e') returning id`,
        [businessToday()],
      );
    }
    await run();
  } finally {
    if (seeded) await query(`delete from fx_rate where id=$1`, [seeded]);
  }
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
  await withMepRate(async () => {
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
});

test("All starts at the first income, not at the chart's six-month padding", async ({
  page,
}) => {
  await seedIncome([[1, "600"]]);
  await withMepRate(async () => {
    await page.goto("/en/income?cur=ars");
    const history = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Income history" }) });
    await history.getByRole("button", { name: "All" }).click();
    // Last month plus the current one; the average is that one month's 600.
    await expect(history.locator("tbody tr")).toHaveCount(2);
    await expect(history.locator("tfoot")).toContainText("600");
    // No recorded pay yet: the note says the salary uses the MEP, not "the last pay".
    await expect(page.getByText("until a pay is recorded")).toBeVisible();
  });
});
