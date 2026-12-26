import { expect, test, type Page } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

const businessToday = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
  await query(`update "user" set variable_income_target = 60 where id = $1`, [
    u.id,
  ]);
});
test.afterEach(async () => {
  await u.cleanup();
});

/** A stock held for `qty` at 100 USD; `priced: false` leaves it with no quote. */
async function hold(symbol: string, qty: number, priced = true) {
  const id = (
    await query<{ id: string }>(
      `insert into instrument(user_id,symbol,name,type,currency,market) values($1,$2,$2,'stock','USD','X') returning id`,
      [u.id, symbol],
    )
  )[0].id;
  await query(
    `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2026-03-10','buy',$4,100,0,$5,'USD')`,
    [u.id, u.accountId, id, qty, -qty * 100],
  );
  if (priced)
    await query(
      `insert into price(instrument_id,date,close,currency,source) values($1,$2,100,'USD','e2e-tmp')`,
      [id, businessToday()],
    );
}

const card = (page: Page) =>
  page.locator("section", {
    has: page.getByRole("heading", { name: "Rebalancing" }),
  });

test("rebalancing: nothing held says there is no mix yet", async ({ page }) => {
  await page.goto("/en/investments/distribution?cur=usd");
  await expect(card(page)).toContainText(
    "Nothing is held in variable or fixed income yet",
  );
  await expect(card(page)).not.toContainText("Within one point");
});

test("rebalancing: a side over the goal says how much to move, split by asset", async ({
  page,
}) => {
  await hold("E2EAAA", 10);
  await hold("E2EBBB", 5);
  await page.goto("/en/investments/distribution?cur=usd");
  // 1,500 all in variable income against a 60 % goal: move 600.
  await expect(card(page)).toContainText("Sell $600.00 of variable income");
  const list = card(page).getByRole("listitem");
  await expect(list.filter({ hasText: "E2EAAA" })).toContainText("$400.00");
  await expect(list.filter({ hasText: "E2EBBB" })).toContainText("$200.00");
});

test("rebalancing: the calculator splits an amount to the cent", async ({
  page,
}) => {
  await hold("E2EAAA", 10);
  await hold("E2EBBB", 5);
  await page.goto("/en/investments/distribution?cur=usd");
  const amount = card(page).getByLabel(/amount/i);
  // Typed before hydration, the text reaches the box but not the component:
  // retry until the result, not the box, shows it.
  await expect(async () => {
    await amount.fill("");
    await amount.pressSequentially("100.009");
    // Cents never add up to more than typed.
    await expect(card(page).getByText("$100.00").first()).toBeVisible({
      timeout: 1000,
    });
  }).toPass();
  await expect(card(page)).not.toContainText("$100.01");
});

test("rebalancing: a holding with no price hides the plan", async ({
  page,
}) => {
  await hold("E2EAAA", 10);
  await hold("E2ENOPX", 3, false);
  await page.goto("/en/investments/distribution?cur=usd");
  await expect(card(page)).toContainText("1 holding in variable or fixed");
  await expect(card(page)).not.toContainText("Sell $");
});

test("rebalancing: in pesos the amounts use the MEP rate, not net worth", async ({
  page,
}) => {
  const latestMep = async () =>
    (
      await query<{ rate: string }>(
        `select rate from fx_rate where base='USD' and quote='ARS' and rate_type='mep' and date <= $1 order by date desc limit 1`,
        [businessToday()],
      )
    )[0];
  // A database without rates (a fresh CI one) gets one for the length of the
  // test; a real one keeps its own, which is what the page will read.
  let seeded: string | undefined;
  try {
    let rate = await latestMep();
    if (!rate) {
      [{ id: seeded }] = await query<{ id: string }>(
        `insert into fx_rate(date,base,quote,rate_type,rate,source) values($1,'USD','ARS','mep',1200,'e2e') returning id`,
        [businessToday()],
      );
      rate = { rate: "1200" };
    }
    await hold("E2EAAA", 10);
    await hold("E2EBBB", 5);
    await page.goto("/en/investments/distribution?cur=ars");
    const pesos = (600 * Number(rate.rate)).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    await expect(card(page)).toContainText(`Sell ARS ${pesos} of variable`);
  } finally {
    if (seeded) await query(`delete from fx_rate where id=$1`, [seeded]);
  }
});
