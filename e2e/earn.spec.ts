import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

async function deposit(
  instrumentId: string,
  name: string,
  nextPayout: string,
  active: boolean,
) {
  await query(
    `insert into earn_deposit(user_id,name,account_id,instrument_id,principal,rate_pct,every_days,next_payout_date,is_active) values($1,$2,$3,$4,'100','10',30,$5,$6)`,
    [u.id, name, u.accountId, instrumentId, nextPayout, active],
  );
}

test("earn: paused deposits go last, whatever their payout date", async ({
  page,
}) => {
  const [{ id }] = await query<{ id: string }>(
    `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2EEARN','E2EEARN','crypto','USD','X') returning id`,
    [u.id],
  );
  // The paused one pays first, so a plain date order would put it in the middle.
  await deposit(id, "E2E paused", "2030-01-01", false);
  await deposit(id, "E2E active early", "2030-01-02", true);
  await deposit(id, "E2E active late", "2030-01-03", true);

  await page.goto("/en/crypto/earn");
  const names = page.locator("div.rounded-xl div.font-medium");
  await expect(names).toHaveText([
    "E2E active early",
    "E2E active late",
    "E2E paused",
  ]);
  // Dimming is not enough for everyone: the paused one also says so.
  const cards = page
    .locator("div.rounded-xl")
    .filter({ has: page.locator("div.font-medium") });
  await expect(cards.nth(2)).toContainText("Paused");
  await expect(cards.nth(0)).not.toContainText("Paused");
  await expect(cards.nth(1)).not.toContainText("Paused");
});
