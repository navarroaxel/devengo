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
  await expect(card.getByRole("heading")).toHaveText("GoldNexo loyalty");
  // The share is in the icon's tooltip, not repeated in the card.
  await expect(card).not.toContainText("5.26%");
  await expect(card.locator("img")).toHaveAttribute(
    "title",
    "Gold · NEXO token is 5.26% of your assets",
  );
  await expect(card).toContainText(
    "Add about $90.00 in NEXO to reach Platinum",
  );
  // Below the top it is what is missing that matters, not what can be lost.
  await expect(card).not.toContainText("NEXO can lose");
  await expect(card).not.toContainText("minimum balance");
});

test("nexo loyalty: warns below the minimum balance", async ({ page }) => {
  await hold("NEXO", 50);
  await hold("E2EOTHER", 450); // 500 total, under 1000
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toContainText(
    "under the $1,000.00 minimum balance",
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
  await expect(card.getByRole("heading")).toHaveText("BaseNexo loyalty");
  await expect(card).toContainText("Add about $20.00 in NEXO to reach Silver");
  // Nothing to lose at the lowest tier.
  await expect(card).not.toContainText("NEXO can lose");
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
  await expect(card.getByRole("heading")).toHaveText("SilverNexo loyalty");
  await expect(card).toContainText("Add about $58.00 in NEXO to reach Gold");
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
  await expect(card.getByRole("heading")).toHaveText("PlatinumNexo loyalty");
  await expect(card).toContainText(
    "NEXO can lose $130.00 before you drop below Platinum",
  );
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
  // A huge position elsewhere must not move the share: 100 against 1900.
  await expect(page.getByTestId("nexo-loyalty").locator("img")).toHaveAttribute(
    "title",
    /5\.26% of your assets/,
  );
});

test("nexo loyalty: spanish copy", async ({ page }) => {
  await hold("NEXO", 200);
  await hold("E2EOTHER", 1800);
  await page.goto("/es/crypto/earn");
  const card = page.getByTestId("nexo-loyalty");
  await expect(card.getByRole("heading")).toHaveText("PlatinumLealtad de Nexo");
  await expect(card).toContainText("El NEXO puede perder");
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
  await expect(icon).toHaveAttribute(
    "title",
    "Platinum · NEXO token is 11.11% of your assets",
  );
  await expect(icon).toHaveAttribute("alt", /Platinum/);
  // After the balance, in the DOM: the icon follows the balance element.
  await expect(
    heading
      .getByTestId("account-balance")
      .locator("xpath=following-sibling::*[1]"),
  ).toHaveAttribute("data-testid", "nexo-loyalty-icon");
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

async function holdType(symbol: string, type: string, qty: number, price = 1) {
  const [{ id }] = await query<{ id: string }>(
    `insert into instrument(user_id,symbol,name,type,currency,market) values($1,$2,$2,$3,'USD','X') returning id`,
    [u.id, symbol, type],
  );
  if (price > 0)
    await query(
      `insert into price(instrument_id,date,close,currency,source) values($1,(now() at time zone 'America/Argentina/Buenos_Aires')::date,$2,'USD','e2e')`,
      [id, price],
    );
  await query(
    `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2020-01-01','buy',$4,1,0,$5,'USD')`,
    [u.id, u.accountId, id, qty, -qty],
  );
}

test("nexo loyalty: small amounts keep their cents and round the safe way", async ({
  page,
}) => {
  // 99.609 against 1000: platinum is 0.391 away. What is missing rounds up
  // ("$0.40", never "$0.39" or "$0").
  await hold("NEXO", 99.609);
  await hold("E2EOTHER", 1000);
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toContainText(
    "Add about $0.40 in NEXO to reach Platinum",
  );
  await page.getByTestId("nexo-loyalty").getByText("Gold").first().waitFor();
  // 100.606 against 1000: 0.606 of room rounds down, not to "$0.61" or "$1".
  await query(`delete from investment_txn where user_id=$1`, [u.id]);
  await query(`delete from instrument where user_id=$1`, [u.id]);
  await hold("NEXO", 100.606);
  await hold("E2EOTHER", 1000);
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toContainText(
    "NEXO can lose $0.60 before",
  );
});

test("nexo loyalty: the card and the /crypto icon count every instrument type", async ({
  page,
}) => {
  // NEXO 100 of 1000 crypto is platinum (11%); with a 1100 bond it is gold.
  await hold("NEXO", 100);
  await hold("E2EOTHER", 900);
  await holdType("E2EBOND", "bond", 1100);
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toContainText("Gold");
  await page.goto("/en/crypto");
  await expect(page.getByTestId("nexo-loyalty-icon")).toHaveAttribute(
    "src",
    "/loyalty/nexo-gold.svg",
  );
});

test("nexo loyalty: a holding without a price means no tier, not a wrong one", async ({
  page,
}) => {
  await hold("NEXO", 100);
  await hold("E2EOTHER", 1000);
  await holdType("E2ENOPRICE", "crypto", 9000, 0);
  await page.goto("/en/crypto/earn");
  const card = page.getByTestId("nexo-loyalty");
  await expect(card).toContainText("no price or exchange rate");
  await expect(card).not.toContainText("Platinum");
  await expect(card.locator("img")).toHaveCount(0);
  await page.goto("/en/crypto");
  await expect(page.getByTestId("nexo-loyalty-icon")).toHaveCount(0);
});

test("nexo loyalty: a purchase dated in the future does not raise today's tier", async ({
  page,
}) => {
  await hold("NEXO", 100); // 100 against 1900: 5.26%, gold
  await hold("E2EOTHER", 1900);
  const [{ id }] = await query<{ id: string }>(
    `select id from instrument where user_id=$1 and symbol='NEXO'`,
    [u.id],
  );
  await query(
    `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,(now() + interval '30 days')::date,'buy',1000,1,0,-1000,'USD')`,
    [u.id, u.accountId, id],
  );
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toContainText("Gold");
  await page.goto("/en/crypto");
  await expect(page.getByTestId("nexo-loyalty-icon")).toHaveAttribute(
    "src",
    "/loyalty/nexo-gold.svg",
  );
});

test("nexo loyalty: the icon is on /investments too, with the same tooltip", async ({
  page,
}) => {
  await hold("NEXO", 100);
  await hold("E2EOTHER", 900); // 11.11%: platinum
  await page.goto("/en/investments");
  const heading = page.getByRole("heading", { name: /Nexo ·/ });
  const icon = heading.getByTestId("nexo-loyalty-icon");
  await expect(icon).toHaveAttribute("src", "/loyalty/nexo-platinum.svg");
  await expect(icon).toHaveAttribute(
    "title",
    "Platinum · NEXO token is 11.11% of your assets",
  );
  await expect(
    heading
      .getByTestId("account-balance")
      .locator("xpath=following-sibling::*[1]"),
  ).toHaveAttribute("data-testid", "nexo-loyalty-icon");
  // Spanish copy.
  await page.goto("/es/investments");
  await expect(
    page
      .getByRole("heading", { name: /Nexo ·/ })
      .getByTestId("nexo-loyalty-icon"),
  ).toHaveAttribute(
    "title",
    "Platinum · el token NEXO es el 11,11% de tus activos",
  );
});

test("nexo loyalty: no icon on /investments with an incomplete valuation", async ({
  page,
}) => {
  await hold("NEXO", 100);
  await hold("E2EOTHER", 900);
  await holdType("E2ENOPRICE", "crypto", 9000, 0);
  await page.goto("/en/investments");
  await expect(page.getByTestId("nexo-loyalty-icon")).toHaveCount(0);
});

test("nexo loyalty: the Earn card follows the platform filter", async ({
  page,
}) => {
  await hold("NEXO", 200);
  await hold("E2EOTHER", 1800);
  const [{ id: ins }] = await query<{ id: string }>(
    `select id from instrument where user_id=$1 and symbol='NEXO'`,
    [u.id],
  );
  const [{ id: other }] = await query<{ id: string }>(
    `insert into finance_account(user_id,name,type,currency) values($1,'E2E Other','exchange','USD') returning id`,
    [u.id],
  );
  for (const acc of [u.accountId, other])
    await query(
      `insert into earn_deposit(user_id,name,account_id,instrument_id,principal,rate_pct,every_days,next_payout_date,is_active) values($1,'E2E dep',$2,$3,'1','5',30,'2030-01-01',true)`,
      [u.id, acc, ins],
    );
  const card = page.getByTestId("nexo-loyalty");

  await page.goto("/en/crypto/earn");
  await expect(card).toBeVisible();
  await page.goto(`/en/crypto/earn?accounts=${other}`);
  await expect(page.getByText("E2E dep")).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.goto(`/en/crypto/earn?accounts=${u.accountId}`);
  await expect(card).toBeVisible();
});

test("nexo loyalty: the Earn card sits on the same row as the platform filter", async ({
  page,
}) => {
  await hold("NEXO", 200);
  await hold("E2EOTHER", 1800);
  const [{ id: ins }] = await query<{ id: string }>(
    `select id from instrument where user_id=$1 and symbol='NEXO'`,
    [u.id],
  );
  const [{ id: other }] = await query<{ id: string }>(
    `insert into finance_account(user_id,name,type,currency) values($1,'E2E Other','exchange','USD') returning id`,
    [u.id],
  );
  for (const acc of [u.accountId, other])
    await query(
      `insert into earn_deposit(user_id,name,account_id,instrument_id,principal,rate_pct,every_days,next_payout_date,is_active) values($1,'E2E dep',$2,$3,'1','5',30,'2030-01-01',true)`,
      [u.id, acc, ins],
    );
  await page.goto("/en/crypto/earn");
  const [f, c] = await Promise.all([
    page.getByRole("combobox", { name: "Platform" }).boundingBox(),
    page.getByTestId("nexo-loyalty").boundingBox(),
  ]);
  // Same row, the card to the right of the filter.
  expect(Math.abs(f!.y + f!.height / 2 - (c!.y + c!.height / 2))).toBeLessThan(
    30,
  );
  expect(c!.x).toBeGreaterThan(f!.x + f!.width - 1);
});

test("nexo loyalty: no empty row on Earn without platforms to filter or a Nexo account", async ({
  page,
}) => {
  await query(`update finance_account set name='Other' where id=$1`, [
    u.accountId,
  ]);
  await page.goto("/en/crypto/earn");
  await expect(page.getByTestId("nexo-loyalty")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Platform" })).toHaveCount(0);
});
