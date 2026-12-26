import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

// Same as the other specs: the page's "today" is the business day, not the
// database's UTC date.
const today = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

async function card() {
  const id = randomUUID();
  await query(
    `insert into finance_account(id,user_id,name,type,currency) values($1,$2,'E2E Visa Card','credit_card','ARS')`,
    [id, u.id],
  );
  return id;
}

const add = (
  accountId: string,
  amount: number,
  description: string,
  currency = "ARS",
) =>
  query<{ id: string }>(
    `insert into transaction(user_id,account_id,date,amount,currency,description) values($1,$2,$3,$4,$5,$6) returning id`,
    [u.id, accountId, today(), amount, currency, description],
  ).then((r) => r[0].id);

test("a clean ledger says there is nothing to review", async ({ page }) => {
  await add(u.accountId, -100, "e2e fine");
  await page.goto("/en/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByTestId("health-notice")).toHaveCount(0);

  await page.goto("/en/settings/health");
  await expect(page.getByTestId("health-empty")).toBeVisible();
});

test("typing mistakes are listed, and the dashboard points at them", async ({
  page,
}) => {
  await card();
  await add(u.accountId, -5000, "E2E Visa Card");
  await add(u.accountId, -777, "e2e alpha");
  await add(u.accountId, -777, "e2e beta");
  await add(u.accountId, -20, "e2e dollars on a peso account", "USD");

  await page.goto("/en/dashboard");
  const notice = page.getByTestId("health-notice");
  await expect(notice).toContainText("3 things to review");
  await notice.getByRole("link", { name: "Review" }).click();
  await expect(page).toHaveURL(/\/en\/settings\/health/);

  await expect(page.getByTestId("health-cardPaymentAsExpense")).toContainText(
    "E2E Visa Card",
  );
  const dup = page.getByTestId("health-possibleDuplicate");
  await expect(dup).toContainText("2 movements");
  await expect(page.getByTestId("health-currencyMismatch")).toContainText(
    "e2e dollars on a peso account",
  );

  // The link lands on the day and account of the finding.
  await dup.getByRole("link", { name: "Open in movements" }).click();
  await expect(page.getByRole("row", { name: /e2e alpha/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /e2e beta/ })).toBeVisible();
});

test("the same payment made as a transfer to the card is not flagged", async ({
  page,
}) => {
  const cardId = await card();
  const out = await add(u.accountId, -5000, "E2E Visa Card");
  const inn = await add(cardId, 5000, "E2E Visa Card");
  await query(
    `insert into transfer(user_id,from_transaction_id,to_transaction_id) values($1,$2,$3)`,
    [u.id, out, inn],
  );
  await page.goto("/en/settings/health");
  await expect(page.getByTestId("health-empty")).toBeVisible();
});

test("the notice and the page read in Spanish, with the plural right", async ({
  page,
}) => {
  await add(u.accountId, -20, "e2e dolares en cuenta de pesos", "USD");
  await page.goto("/es/dashboard");
  await expect(page.getByTestId("health-notice")).toContainText(
    "1 cosa para revisar en tus datos",
  );
  await page.goto("/es/settings/health");
  await expect(
    page.getByRole("heading", { name: "Salud de los datos" }),
  ).toBeVisible();
  await expect(page.getByTestId("health-currencyMismatch")).toContainText(
    "Cargados en otra moneda que su cuenta",
  );
});

test("a mistake dated in the future is not part of the last 120 days", async ({
  page,
}) => {
  await query(
    `insert into transaction(user_id,account_id,date,amount,currency,description) values($1,$2,(now() + interval '40 days')::date,-20,'USD','e2e planned dollars')`,
    [u.id, u.accountId],
  );
  await page.goto("/en/settings/health");
  await expect(page.getByTestId("health-empty")).toBeVisible();
});
