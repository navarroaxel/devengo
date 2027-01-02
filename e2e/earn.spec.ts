import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAsTestUser, openDialog, query, type TestUser } from "./helpers";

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
  updatedAt = "2020-01-01",
  endDate: string | null = null,
) {
  await query(
    `insert into earn_deposit(user_id,name,account_id,instrument_id,principal,rate_pct,every_days,next_payout_date,is_active,updated_at,end_date) values($1,$2,$3,$4,'100','10',30,$5,$6,$7,$8)`,
    [
      u.id,
      name,
      u.accountId,
      instrumentId,
      nextPayout,
      active,
      updatedAt,
      endDate,
    ],
  );
}

async function instrument() {
  const [{ id }] = await query<{ id: string }>(
    `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2EEARN','E2EEARN','crypto','USD','X') returning id`,
    [u.id],
  );
  return id;
}

const cardsOf = (page: Page) =>
  page
    .locator("div.rounded-xl")
    .filter({ has: page.locator("div.font-medium") });
const namesOf = (page: Page) => page.locator("div.rounded-xl div.font-medium");

// Product of the opacity up the tree: what the eye gets, not one element's.
const opacityOf = (locator: Locator) =>
  locator.evaluate((el) => {
    let o = 1;
    for (let n: Element | null = el; n; n = n.parentElement)
      o *= Number(getComputedStyle(n).opacity);
    return o;
  });

test("earn: paused deposits go last, the oldest at the tail", async ({
  page,
}) => {
  const id = await instrument();
  // Paused long ago and paused recently, both paying before the active ones,
  // so a plain date order would leave them in the middle.
  await deposit(id, "E2E paused old", "2030-01-01", false, "2020-01-01");
  await deposit(id, "E2E paused recent", "2030-01-05", false, "2020-06-01");
  await deposit(id, "E2E active early", "2030-01-02", true);
  await deposit(id, "E2E active late", "2030-01-03", true);

  await page.goto("/en/crypto/earn");
  await expect(namesOf(page)).toHaveText([
    "E2E active early",
    "E2E active late",
    "E2E paused recent",
    "E2E paused old",
  ]);
  const cards = cardsOf(page);
  // Not only dimmed: the paused ones say so, the active ones do not.
  await expect(cards.nth(2)).toContainText("Paused");
  await expect(cards.nth(3)).toContainText("Paused");
  await expect(cards.nth(0)).not.toContainText("Paused");
  await expect(cards.nth(1)).not.toContainText("Paused");
  // Small text under 60 % opacity loses its contrast: the label and the
  // details of a paused deposit stay at full opacity.
  expect(
    await opacityOf(cards.nth(2).getByText("Paused", { exact: true })),
  ).toBe(1);
  expect(await opacityOf(cards.nth(2).getByText("Next payout"))).toBe(1);
  expect(await opacityOf(cards.nth(2).getByText("E2E paused recent"))).toBe(1);
});

test("earn: a fixed term that ran out says Ended, not Paused", async ({
  page,
}) => {
  const id = await instrument();
  // Switched off by the accrual once its last payout was made.
  await deposit(
    id,
    "E2E matured",
    "2020-02-09",
    false,
    "2020-01-01",
    "2020-01-10",
  );
  await deposit(id, "E2E stopped", "2030-01-05", false, "2020-01-02");
  // Paused by hand, then edited so the next payout falls after an end date
  // that is still ahead: nothing has ended.
  await deposit(
    id,
    "E2E edited",
    "2030-02-09",
    false,
    "2020-01-03",
    "2030-01-10",
  );

  await page.goto("/en/crypto/earn");
  const cards = cardsOf(page);
  const matured = cards.filter({ hasText: "E2E matured" });
  const stopped = cards.filter({ hasText: "E2E stopped" });
  await expect(matured.getByText("Ended", { exact: true })).toBeVisible();
  await expect(matured).not.toContainText("Paused");
  await expect(stopped.getByText("Paused", { exact: true })).toBeVisible();
  await expect(stopped).not.toContainText("Ended");
  const edited = cards.filter({ hasText: "E2E edited" });
  await expect(edited.getByText("Paused", { exact: true })).toBeVisible();
  await expect(edited).not.toContainText("Ended");
});

test("earn: editing a paused deposit keeps its place in the list", async ({
  page,
}) => {
  const id = await instrument();
  await deposit(id, "E2E paused recent", "2030-01-05", false, "2020-06-01");
  await deposit(id, "E2E paused old", "2030-01-01", false, "2020-01-01");

  await page.goto("/en/crypto/earn");
  await expect(namesOf(page)).toHaveText([
    "E2E paused recent",
    "E2E paused old",
  ]);
  // Saving the oldest one, untouched, must not make it look freshly paused.
  const dialog = await openDialog(
    page,
    cardsOf(page)
      .filter({ hasText: "E2E paused old" })
      .getByRole("button", { name: "Edit" }),
  );
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(namesOf(page)).toHaveText([
    "E2E paused recent",
    "E2E paused old",
  ]);
});
