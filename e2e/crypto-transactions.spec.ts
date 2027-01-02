import { expect, test, type Page } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

async function instrument(symbol: string, type: "crypto" | "stock") {
  const [{ id }] = await query<{ id: string }>(
    `insert into instrument(user_id,symbol,name,type,currency,market) values($1,$2,$2,$3,'USD','X') returning id`,
    [u.id, symbol, type],
  );
  return id;
}

async function txn(
  instrumentId: string,
  date: string,
  type: "buy" | "sell",
  accountId = u.accountId,
) {
  await query(
    `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,$4,$5,1,10,0,$6,'USD')`,
    [u.id, accountId, instrumentId, date, type, type === "buy" ? -10 : 10],
  );
}

const symbolsOf = (page: Page) =>
  page.locator("table:visible tbody tr td:nth-child(3)");

async function seed() {
  const btc = await instrument("E2EBTC", "crypto");
  const eth = await instrument("E2EETH", "crypto");
  const stock = await instrument("E2ESTOCK", "stock");
  const [{ id: other }] = await query<{ id: string }>(
    `insert into finance_account(user_id,name,type,currency) values($1,'E2E Exchange','exchange','USD') returning id`,
    [u.id],
  );
  await txn(btc, "2026-01-10", "buy");
  await txn(btc, "2026-02-10", "sell");
  await txn(eth, "2026-03-10", "buy", other);
  await txn(stock, "2026-03-11", "buy");
  return { btc, eth, other };
}

test("crypto transactions: lists crypto only, newest first", async ({
  page,
}) => {
  await seed();
  await page.goto("/en/crypto/transactions");
  await expect(symbolsOf(page)).toHaveText(["E2EETH", "E2EBTC", "E2EBTC"]);
  await expect(page.getByText("E2ESTOCK")).toHaveCount(0);
});

test("crypto transactions: filters by date range, account, coin and type", async ({
  page,
}) => {
  const { btc, other } = await seed();

  await page.goto("/en/crypto/transactions?from=2026-02-01&to=2026-02-28");
  await expect(symbolsOf(page)).toHaveText(["E2EBTC"]);
  // Both ends are inclusive.
  await page.goto("/en/crypto/transactions?from=2026-01-10&to=2026-03-10");
  await expect(symbolsOf(page)).toHaveCount(3);

  await page.goto(`/en/crypto/transactions?accountId=${other}`);
  await expect(symbolsOf(page)).toHaveText(["E2EETH"]);

  await page.goto(`/en/crypto/transactions?instrumentId=${btc}`);
  await expect(symbolsOf(page)).toHaveText(["E2EBTC", "E2EBTC"]);

  await page.goto("/en/crypto/transactions?type=sell");
  await expect(symbolsOf(page)).toHaveText(["E2EBTC"]);

  // A garbage date is ignored instead of breaking the page.
  await page.goto("/en/crypto/transactions?from=nope&to=2026-13-99x");
  await expect(symbolsOf(page)).toHaveCount(3);
});

test("crypto transactions: the form keeps the filters and can be cleared", async ({
  page,
}) => {
  await seed();
  await page.goto("/en/crypto/transactions");
  await expect(page.getByRole("link", { name: "Clear" })).toHaveCount(0);
  await page.getByLabel("From").fill("2026-03-01");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/from=2026-03-01/);
  await expect(symbolsOf(page)).toHaveText(["E2EETH"]);
  await expect(page.getByLabel("From")).toHaveValue("2026-03-01");

  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/crypto\/transactions$/);
  await expect(symbolsOf(page)).toHaveCount(3);
});

test("crypto transactions: the coin filter only offers crypto", async ({
  page,
}) => {
  await seed();
  await page.goto("/en/crypto/transactions");
  await page.getByRole("combobox", { name: "Instrument" }).click();
  await expect(page.getByRole("option", { name: /E2EBTC/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /E2ESTOCK/ })).toHaveCount(0);
});

test("crypto transactions: spanish labels", async ({ page }) => {
  await seed();
  await page.goto("/es/crypto/transactions");
  await expect(
    page.getByRole("heading", { name: "Crypto Operaciones" }),
  ).toBeVisible();
  await expect(page.getByLabel("Desde")).toBeVisible();
  await expect(page.getByLabel("Hasta")).toBeVisible();
});

test("crypto page: links to the transactions and no longer lists them", async ({
  page,
}) => {
  await seed();
  await page.goto("/en/crypto");
  await expect(page.getByRole("heading", { name: "Movements" })).toHaveCount(0);
  await expect(page.getByText("E2EBTC")).toHaveCount(0);
  await page
    .getByRole("navigation")
    .filter({ hasText: "Holdings" })
    .getByRole("link", { name: "Transactions" })
    .click();
  await expect(page).toHaveURL(/\/crypto\/transactions$/);
  await expect(symbolsOf(page)).toHaveCount(3);
});

test("crypto transactions: ?new=deposit opens the form, old /crypto link redirects", async ({
  page,
}) => {
  await page.goto("/en/crypto/transactions?new=deposit");
  await expect(page.getByRole("dialog").getByLabel("Type")).toHaveValue(
    "deposit",
  );
  await page.goto("/en/crypto?new=deposit");
  await expect(page).toHaveURL(/\/crypto\/transactions/);
  await expect(page.getByRole("dialog").getByLabel("Type")).toHaveValue(
    "deposit",
  );
});

test("crypto pages share one section menu", async ({ page }) => {
  for (const [path, active, title] of [
    ["/en/crypto", "Holdings", "Crypto"],
    ["/en/crypto/transactions", "Transactions", "Crypto Transactions"],
    ["/en/crypto/earn", "Earn", "Crypto Earn"],
  ] as const) {
    await page.goto(path);
    // Every page says it is crypto, so it is clear where you are.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    const nav = page.getByRole("navigation").filter({ hasText: "Holdings" });
    await expect(nav.getByRole("link")).toHaveText([
      "Holdings",
      "Transactions",
      "Earn",
    ]);
    await expect(nav.locator("[aria-current=page]")).toHaveText(active);
  }
  await page.goto("/en/investments");
  await expect(
    page.locator("nav [aria-current=page]").filter({ hasText: "Holdings" }),
  ).toBeVisible();
});

test("crypto transactions: malformed ids and impossible dates are ignored", async ({
  page,
}) => {
  await seed();
  for (const qs of [
    `accountId=${"-".repeat(36)}`,
    `instrumentId=${"a".repeat(36)}`,
    "from=2026-02-30",
    "to=2026-13-99",
    "from=2026-02-31&to=2026-04-31",
  ]) {
    const res = await page.goto(`/en/crypto/transactions?${qs}`);
    expect(res!.status(), qs).toBe(200);
    await expect(symbolsOf(page), qs).toHaveCount(3);
  }
});

test("investments transactions: a malformed id is ignored too", async ({
  page,
}) => {
  const res = await page.goto(
    `/en/investments/transactions?accountId=${"-".repeat(36)}`,
  );
  expect(res!.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("crypto transactions: Clear resets the selects, not only the list", async ({
  page,
}) => {
  const { other } = await seed();
  await page.goto(`/en/crypto/transactions?type=sell&accountId=${other}`);
  await expect(page.getByLabel("Type", { exact: true })).toHaveValue("sell");
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/crypto\/transactions$/);
  await expect(page.getByLabel("Type", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Account", { exact: true })).toHaveValue("");
  // Submitting now must not bring the old filters back.
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).not.toHaveURL(/(type|accountId)=[^&]/);
});

test("crypto transactions: the account list does not depend on the rows shown", async ({
  page,
}) => {
  const { other } = await seed();
  await query(`update finance_account set is_active=false where id=$1`, [
    other,
  ]);
  const opts = async () =>
    page
      .getByLabel("Account", { exact: true })
      .locator("option")
      .allInnerTexts();
  // Filtered to a date with no rows, and the other account inactive.
  await page.goto("/en/crypto/transactions?from=2030-01-01");
  expect(await opts()).toEqual(
    expect.arrayContaining(["E2E Bank", "E2E Exchange"]),
  );
  // Filtered to the inactive account itself: still offered and selected.
  await page.goto(`/en/crypto/transactions?accountId=${other}&type=sell`);
  await expect(page.getByLabel("Account", { exact: true })).toHaveValue(other);
});

test("phone quick-add on the list keeps its filters", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed();
  await page.goto("/en/crypto/transactions?from=2026-03-01&type=buy");
  await page.getByRole("link", { name: "Crypto deposit" }).click();
  await expect(page.getByRole("dialog").getByLabel("Type")).toHaveValue(
    "deposit",
  );
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/from=2026-03-01/);
  await expect(page).toHaveURL(/type=buy/);
  await expect(page).not.toHaveURL(/new=/);
});

test("crypto pages: the titles read alike in both languages", async ({
  page,
}) => {
  for (const [path, title] of [
    ["/es/crypto", "Crypto"],
    ["/es/crypto/transactions", "Crypto Operaciones"],
    ["/es/crypto/earn", "Crypto Earn"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  }
});

test("crypto transactions: an upper case account id still selects the account", async ({
  page,
}) => {
  const { other } = await seed();
  await page.goto(`/en/crypto/transactions?accountId=${other.toUpperCase()}`);
  await expect(symbolsOf(page)).toHaveText(["E2EETH"]);
  await expect(page.getByLabel("Account", { exact: true })).toHaveValue(other);
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(
    page.getByRole("dialog").locator("select[name=accountId]"),
  ).toHaveValue(other);
});

test("phone quick-add: a modified click opens a tab and leaves the list alone", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed();
  await page.goto("/en/crypto/transactions?type=buy");
  const [tab] = await Promise.all([
    context.waitForEvent("page"),
    page
      .getByRole("link", { name: "Crypto deposit" })
      .click({ modifiers: ["Control"] }),
  ]);
  await expect(tab).toHaveURL(/new=deposit/);
  // This tab did not navigate nor open the form.
  await expect(page).toHaveURL(/type=buy/);
  await expect(page).not.toHaveURL(/new=/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
