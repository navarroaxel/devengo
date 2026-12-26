import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser, openDialog } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

test("add an expense", async ({ page }) => {
  await page.goto("/en/transactions");
  await openDialog(
    page,
    page.getByRole("button", { name: "Add", exact: true }),
  );
  await page.getByLabel(/^Amount/).fill("1234.50");
  await page.getByLabel("Description").fill("e2e lunch");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("e2e lunch")).toBeVisible();

  const rows = await query<{ amount: string; currency: string }>(
    `select amount::text, currency from transaction where user_id=$1`,
    [u.id],
  );
  expect(rows).toEqual([{ amount: "-1234.50000000", currency: "ARS" }]);
});

test("pay a bill creates the expense and marks it paid", async ({ page }) => {
  await page.goto("/en/bills");
  await expect(page.getByText("E2E Electricity").first()).toBeVisible();
  await openDialog(
    page,
    page.getByRole("button", { name: "Pay", exact: true }).first(),
  );
  await page.getByRole("button", { name: "Confirm payment" }).click();
  await expect(page.getByText("Marked as paid")).toBeVisible();

  // Only the first occurrence (the seeded one) was paid.
  const [occ] = await query<{ status: string; transaction_id: string | null }>(
    `select status, transaction_id from bill_occurrence where id=$1`,
    [u.occurrenceId],
  );
  expect(occ.status).toBe("paid");
  expect(occ.transaction_id).not.toBeNull();
  const [tx] = await query<{ amount: string }>(
    `select amount::text from transaction where user_id=$1`,
    [u.id],
  );
  expect(tx.amount).toBe("-15000.00000000");
});

test("export is scoped to the signed-in user", async ({ page }) => {
  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.tables.accounts.map((a: { name: string }) => a.name)).toEqual([
    "E2E Bank",
  ]);
  expect(JSON.stringify(body)).not.toContain("session_token");
  expect((await page.request.get("/api/export?table=nope")).status()).toBe(400);
});

test("export requires a session", async ({ browser }) => {
  const ctx = await browser.newContext();
  const res = await ctx.request.get("http://localhost:3000/api/export", {
    maxRedirects: 0,
  });
  expect(res.status()).not.toBe(200);
  await ctx.close();
});

test("a transfer can only have its description edited, on both legs", async ({
  page,
}) => {
  const [savings] = await query<{ id: string }>(
    `insert into finance_account(id,user_id,name,type,currency) values(gen_random_uuid(),$1,'E2E Savings','bank','ARS') returning id`,
    [u.id],
  );
  const [out] = await query<{ id: string }>(
    `insert into transaction(user_id,date,account_id,amount,currency,description) values($1,current_date,$2,-500,'ARS','e2e move') returning id`,
    [u.id, u.accountId],
  );
  const [inn] = await query<{ id: string }>(
    `insert into transaction(user_id,date,account_id,amount,currency,description) values($1,current_date,$2,500,'ARS','e2e move') returning id`,
    [u.id, savings.id],
  );
  await query(
    `insert into transfer(user_id,from_transaction_id,to_transaction_id) values($1,$2,$3)`,
    [u.id, out.id, inn.id],
  );

  await page.goto("/en/transactions");
  await openDialog(
    page,
    page
      .getByRole("row", { name: /e2e move/ })
      .first()
      .getByRole("button", { name: "Edit", exact: true }),
  );
  await expect(
    page.getByRole("heading", { name: "Edit transfer" }),
  ).toBeVisible();
  await page.getByLabel("Description").fill("e2e renamed");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("e2e renamed").first()).toBeVisible();

  const legs = await query<{ description: string; amount: string }>(
    `select description, amount::text from transaction where user_id=$1 order by amount`,
    [u.id],
  );
  expect(legs).toEqual([
    { description: "e2e renamed", amount: "-500.00000000" },
    { description: "e2e renamed", amount: "500.00000000" },
  ]);
});

test("card instalments: cents differences, stopped purchases and finished ones", async ({
  page,
}) => {
  const user = await loginAsTestUser(page.context());
  try {
    const month = (offset: number) => {
      const d = new Date();
      d.setUTCDate(15);
      d.setUTCMonth(d.getUTCMonth() + offset);
      return d.toISOString().slice(0, 10);
    };
    const charge = (date: string, description: string, amount: number) =>
      query(
        `insert into "transaction"(user_id,account_id,date,amount,currency,description) values($1,$2,$3,$4,'ARS',$5)`,
        [user.id, user.accountId, date, amount, description],
      );
    // First instalment 4 cents above the rest: still one purchase, and over.
    await charge(month(-6), "E2EDONE (1/3)", -37518.57);
    await charge(month(-5), "E2EDONE (2/3)", -37518.53);
    await charge(month(-4), "E2EDONE (3/3)", -37518.53);
    // Stopped long ago while newer statements came in: nothing projected.
    await charge(month(-14), "E2ESTOPPED (11/25)", -3490);
    // Live: instalment 2 of 4 this past month.
    await charge(month(-1), "E2ELIVE (1/4)", -1000);
    await charge(month(0), "E2ELIVE (2/4)", -1000);

    await page.goto("/en/bills/installments");
    const purchases = page.getByRole("table").last();
    await expect(purchases.getByText("E2ELIVE")).toBeVisible();
    await expect(purchases.getByText("2 instalments")).toBeVisible();
    await expect(page.getByText("E2EDONE")).toHaveCount(0);
    await expect(page.getByText("E2ESTOPPED")).toHaveCount(0);
  } finally {
    await user.cleanup();
  }
});
