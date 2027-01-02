import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
  // The card looks for the account named Nexo.
  await query(`update finance_account set name='Nexo' where id=$1`, [
    u.accountId,
  ]);
});
test.afterEach(async () => {
  await u.cleanup();
});

// Priced at 1 USD so the quantities read as dollars.
async function hold(symbol: string, qty: number) {
  const [{ id }] = await query<{ id: string }>(
    `insert into instrument(user_id,symbol,name,type,currency,market) values($1,$2,$2,'crypto','USD','X') returning id`,
    [u.id, symbol],
  );
  await query(
    `insert into price(instrument_id,date,close,currency,source) values($1,(now() at time zone 'America/Argentina/Buenos_Aires')::date,1,'USD','e2e')`,
    [id],
  );
  await query(
    `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2020-01-01','buy',$4,1,0,$5,'USD')`,
    [u.id, u.accountId, id, qty, -qty],
  );
}

test("nexo loyalty: tier, cushion and next tier from the NEXO share", async ({
  page,
}) => {
  await hold("NEXO", 100); // against 1900 others: 5.26%
  await hold("E2EOTHER", 1900);
  await page.goto("/en/crypto/earn");
  const card = page.getByTestId("nexo-loyalty");
  await expect(card).toContainText("Nexo loyalty tier: Gold");
  await expect(card).toContainText(
    "NEXO equals 5.26% of the rest of your Nexo portfolio",
  );
  await expect(card).toContainText("Add about $90 in NEXO to reach Platinum");
  await expect(card).toContainText("before dropping below Gold");
  await expect(card).not.toContainText("minimum balance");
});

test("nexo loyalty: warns below the minimum balance", async ({ page }) => {
  await hold("NEXO", 50);
  await hold("E2EOTHER", 450); // 500 total, under 1000
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toContainText(
    "under the $1,000 minimum balance",
  );
});

test("nexo loyalty: hidden without a Nexo account", async ({ page }) => {
  await query(`update finance_account set name='Other' where id=$1`, [
    u.accountId,
  ]);
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toHaveCount(0);
});

test("nexo loyalty: shows the icon of the tier", async ({ page }) => {
  await hold("NEXO", 200);
  await hold("E2EOTHER", 1800); // 11%
  await page.goto("/en/crypto/earn");
  const icon = page.getByTestId("nexo-loyalty").locator("img");
  await expect(icon).toHaveAttribute("src", "/loyalty/nexo-platinum.svg");
  expect(
    await icon.evaluate((i: HTMLImageElement) => i.naturalWidth),
  ).toBeGreaterThan(0);
});

test("nexo loyalty: base tier shows what is missing for silver", async ({
  page,
}) => {
  await hold("E2EOTHER", 2000);
  await page.goto("/en/crypto/earn");
  const card = page.getByTestId("nexo-loyalty");
  await expect(card).toContainText("Nexo loyalty tier: Base");
  await expect(card).toContainText("NEXO equals 0% of the rest");
  await expect(card).toContainText("Add about $20 in NEXO to reach Silver");
  // Nothing to lose at the lowest tier.
  await expect(card).not.toContainText("before dropping below");
  await expect(card.locator("img")).toHaveAttribute(
    "src",
    "/loyalty/nexo-base.svg",
  );
});

test("nexo loyalty: silver tier", async ({ page }) => {
  await hold("NEXO", 40);
  await hold("E2EOTHER", 1960); // 2.04%
  await page.goto("/en/crypto/earn");
  const card = page.getByTestId("nexo-loyalty");
  await expect(card).toContainText("Nexo loyalty tier: Silver");
  await expect(card).toContainText("Add about $58 in NEXO to reach Gold");
  await expect(card.locator("img")).toHaveAttribute(
    "src",
    "/loyalty/nexo-silver.svg",
  );
});

test("nexo loyalty: platinum has no next tier, only the cushion", async ({
  page,
}) => {
  await hold("NEXO", 300);
  await hold("E2EOTHER", 1700); // 17.6% against the rest
  await page.goto("/en/crypto/earn");
  const card = page.getByTestId("nexo-loyalty");
  await expect(card).toContainText("Nexo loyalty tier: Platinum");
  await expect(card).toContainText("its value can fall $130 before");
  await expect(card).not.toContainText("to reach");
});

test("nexo loyalty: the Nexo account name is matched without case", async ({
  page,
}) => {
  await query(`update finance_account set name=' NEXO ' where id=$1`, [
    u.accountId,
  ]);
  await hold("NEXO", 200);
  await hold("E2EOTHER", 1800);
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toContainText("Platinum");
});

test("nexo loyalty: only counts what is held in the Nexo account", async ({
  page,
}) => {
  await hold("NEXO", 100);
  await hold("E2EOTHER", 1900);
  // A large position elsewhere must not move the share.
  const [{ id: other }] = await query<{ id: string }>(
    `insert into finance_account(user_id,name,type,currency) values($1,'E2E other broker','exchange','USD') returning id`,
    [u.id],
  );
  const [{ id: ins }] = await query<{ id: string }>(
    `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2EBIG','E2EBIG','crypto','USD','X') returning id`,
    [u.id],
  );
  await query(
    `insert into price(instrument_id,date,close,currency,source) values($1,(now() at time zone 'America/Argentina/Buenos_Aires')::date,1,'USD','e2e')`,
    [ins],
  );
  await query(
    `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2020-01-01','buy',100000,1,0,-100000,'USD')`,
    [u.id, other, ins],
  );
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toContainText(
    "5.26% of the rest",
  );
});

test("nexo loyalty: spanish copy", async ({ page }) => {
  await hold("NEXO", 200);
  await hold("E2EOTHER", 1800);
  await page.goto("/es/crypto/earn");
  const card = page.getByTestId("nexo-loyalty");
  await expect(card).toContainText("Nivel de lealtad de Nexo: Platinum");
  await expect(card).toContainText("del resto de tu cartera en Nexo");
  await expect(card).toContainText("antes de bajar de Platinum");
});

test("nexo loyalty: the /crypto holdings show the tier icon next to the Nexo balance", async ({
  page,
}) => {
  await hold("NEXO", 200);
  await hold("E2EOTHER", 1800); // 11%: platinum
  await page.goto("/en/crypto");
  const heading = page.getByRole("heading", { name: /Nexo ·/ });
  const icon = heading.getByTestId("nexo-loyalty-icon");
  await expect(icon).toHaveAttribute("src", "/loyalty/nexo-platinum.svg");
  await expect(icon).toHaveAttribute("title", /Platinum \(11\.11%\)/);
  // After the balance, not before it.
  const [h, i] = await Promise.all([heading.boundingBox(), icon.boundingBox()]);
  expect(i!.x).toBeGreaterThan(h!.x + 20);
});

test("nexo loyalty: no icon on /crypto without a Nexo account", async ({
  page,
}) => {
  await query(`update finance_account set name='Other' where id=$1`, [
    u.accountId,
  ]);
  await hold("E2EOTHER", 1800);
  await page.goto("/en/crypto");
  await expect(page.getByTestId("nexo-loyalty-icon")).toHaveCount(0);
});
