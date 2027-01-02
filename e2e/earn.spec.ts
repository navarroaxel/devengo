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
  updatedAt = "2029-01-01",
) {
  await query(
    `insert into earn_deposit(user_id,name,account_id,instrument_id,principal,rate_pct,every_days,next_payout_date,is_active,updated_at) values($1,$2,$3,$4,'100','10',30,$5,$6,$7)`,
    [u.id, name, u.accountId, instrumentId, nextPayout, active, updatedAt],
  );
}

test("earn: paused deposits go last, the oldest at the tail", async ({
  page,
}) => {
  const [{ id }] = await query<{ id: string }>(
    `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2EEARN','E2EEARN','crypto','USD','X') returning id`,
    [u.id],
  );
  // The paused one pays first, so a plain date order would put it in the middle.
  // Paused long ago, and paused recently: the oldest goes to the very end.
  await deposit(id, "E2E paused old", "2030-01-01", false, "2029-01-01");
  await deposit(id, "E2E paused recent", "2030-01-05", false, "2029-06-01");
  await deposit(id, "E2E active early", "2030-01-02", true);
  await deposit(id, "E2E active late", "2030-01-03", true);

  await page.goto("/en/crypto/earn");
  const names = page.locator("div.rounded-xl div.font-medium");
  await expect(names).toHaveText([
    "E2E active early",
    "E2E active late",
    "E2E paused recent",
    "E2E paused old",
  ]);
  // Dimming is not enough for everyone: the paused one also says so.
  const cards = page
    .locator("div.rounded-xl")
    .filter({ has: page.locator("div.font-medium") });
  await expect(cards.nth(2)).toContainText("Paused");
  await expect(cards.nth(3)).toContainText("Paused");
  await expect(cards.nth(0)).not.toContainText("Paused");
  await expect(cards.nth(1)).not.toContainText("Paused");

  // Dimmed, but not the label: small text under 60 % opacity loses its contrast.
  const opacityOf = (locator: import("@playwright/test").Locator) =>
    locator.evaluate((el) => {
      let o = 1;
      for (let n: Element | null = el; n; n = n.parentElement)
        o *= Number(getComputedStyle(n).opacity);
      return o;
    });
  expect(
    await opacityOf(cards.nth(2).getByText("Paused", { exact: true })),
  ).toBe(1);
  expect(
    await opacityOf(cards.nth(2).getByText("E2E paused recent")),
  ).toBeLessThan(1);
  expect(await opacityOf(cards.nth(0).getByText("E2E active early"))).toBe(1);
});
