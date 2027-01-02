import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
  // Totals in plain USD so no FX rate is involved.
  await query(`update "user" set base_currency='USD_MEP' where id=$1`, [u.id]);
});
test.afterEach(async () => {
  await u.cleanup();
});

// Two platforms, one coin each, priced at 1 USD.
async function seed() {
  await query(`update finance_account set name='E2E Alpha' where id=$1`, [
    u.accountId,
  ]);
  const [{ id: beta }] = await query<{ id: string }>(
    `insert into finance_account(user_id,name,type,currency) values($1,'E2E Beta','exchange','USD') returning id`,
    [u.id],
  );
  for (const [symbol, account, qty] of [
    ["E2EAAA", u.accountId, 100],
    ["E2EBBB", beta, 300],
  ] as const) {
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
      [u.id, account, id, qty, -qty],
    );
  }
  return beta;
}

for (const base of ["/en/crypto", "/en/investments"]) {
  test(`${base}: filter by platform keeps the total of what is left`, async ({
    page,
  }) => {
    const beta = await seed();
    await page.goto(base);
    await expect(page.getByText("E2EAAA").first()).toBeVisible();
    await expect(page.getByText("E2EBBB").first()).toBeVisible();

    await page.getByRole("button", { name: "Filters" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Platform").waitFor();
    await dialog.getByText("E2E Beta").click();
    await dialog.getByRole("button", { name: "Apply" }).click();

    await expect(page).toHaveURL(new RegExp(`accounts=${beta}`));
    await expect(page.getByText("E2EBBB").first()).toBeVisible();
    await expect(page.getByText("E2EAAA")).toHaveCount(0);
    await expect(page.getByText(/Total \(USD\)/)).toContainText("300");
    // The button counts the active filter.
    await expect(page.getByRole("button", { name: /Filters/ })).toContainText(
      "1",
    );
  });
}

test("platform filter: both platforms and a stale id", async ({ page }) => {
  const beta = await seed();
  await page.goto(`/en/crypto?accounts=${u.accountId},${beta}`);
  await expect(page.getByText(/Total \(USD\)/)).toContainText("400");
  // An id that is not ours filters everything out instead of breaking.
  await page.goto("/en/crypto?accounts=00000000-0000-0000-0000-000000000000");
  await expect(page.getByText("E2EAAA")).toHaveCount(0);
});

test("platform filter: clearing removes it from the url", async ({ page }) => {
  const beta = await seed();
  await page.goto(`/en/crypto?accounts=${beta}&q=e2e`);
  await page.getByRole("button", { name: /Filters/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Clear" }).click();
  await expect(page).not.toHaveURL(/accounts=/);
  await expect(page).toHaveURL(/q=e2e/);
  await expect(page.getByText("E2EAAA").first()).toBeVisible();
});

test("platform filter: hidden with a single platform", async ({ page }) => {
  await seed();
  await query(
    `delete from investment_txn where account_id <> $1 and user_id=$2`,
    [u.accountId, u.id],
  );
  await page.goto("/en/crypto");
  await page.getByRole("button", { name: "Filters" }).click();
  await expect(page.getByRole("dialog").getByText("Platform")).toHaveCount(0);
});

for (const base of ["/en/crypto", "/en/investments"]) {
  test(`${base}: refresh prices sits on the total line`, async ({ page }) => {
    await seed();
    await page.goto(base);
    const total = page.getByText(/Total \(USD\)/);
    const refresh = page.getByRole("button", { name: "Refresh prices" });
    const [t, r] = await Promise.all([
      total.boundingBox(),
      refresh.boundingBox(),
    ]);
    // Same row, button to the right of the total.
    expect(
      Math.abs(t!.y + t!.height / 2 - (r!.y + r!.height / 2)),
    ).toBeLessThan(20);
    expect(r!.x).toBeGreaterThan(t!.x + t!.width);
  });
}
