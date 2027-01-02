import { expect, test, type Page } from "@playwright/test";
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

const pick = async (page: Page, name: string) => {
  await page.getByRole("combobox", { name: "Platform" }).click();
  await page.getByRole("option", { name }).click();
};

for (const base of ["/en/crypto", "/en/investments"]) {
  test(`${base}: the platform dropdown filters and keeps the total of what is left`, async ({
    page,
  }) => {
    const beta = await seed();
    await page.goto(base);
    await expect(page.getByText("E2EAAA").first()).toBeVisible();
    await expect(page.getByText("E2EBBB").first()).toBeVisible();

    // Biggest platform first, after "All platforms".
    await page.getByRole("combobox", { name: "Platform" }).click();
    await expect(page.getByRole("option")).toHaveText([
      /All platforms/,
      /E2E Beta\s*1/,
      /E2E Alpha\s*1/,
    ]);
    await page.getByRole("option", { name: /E2E Beta/ }).click();

    await expect(page).toHaveURL(new RegExp(`accounts=${beta}`));
    await expect(page.getByText("E2EBBB").first()).toBeVisible();
    await expect(page.getByText("E2EAAA")).toHaveCount(0);
    await expect(page.getByText(/Total \(USD\)/)).toContainText("300");
    await expect(
      page.getByRole("combobox", { name: "Platform" }),
    ).toContainText("E2E Beta");

    // Back to everything.
    await pick(page, "All platforms");
    await expect(page).not.toHaveURL(/accounts=/);
    await expect(page.getByText("E2EAAA").first()).toBeVisible();
  });
}

test("platform filter: shows the logo of a known platform", async ({
  page,
}) => {
  await seed();
  await query(`update finance_account set name='Bybit' where id=$1`, [
    u.accountId,
  ]);
  await page.goto(`/en/crypto?accounts=${u.accountId}`);
  await expect(
    page.getByRole("combobox", { name: "Platform" }).locator("img"),
  ).toBeVisible();
});

test("platform filter: both platforms and a stale id", async ({ page }) => {
  const beta = await seed();
  await page.goto(`/en/crypto?accounts=${u.accountId},${beta}`);
  await expect(page.getByText(/Total \(USD\)/)).toContainText("400");
  // Several ids from a link read as a count, and choosing replaces them.
  await expect(page.getByRole("combobox", { name: "Platform" })).toContainText(
    "2 platforms",
  );
  await pick(page, "E2E Alpha");
  await expect(page).toHaveURL(new RegExp(`accounts=${u.accountId}$`));
  // An id that is not ours filters everything out instead of breaking.
  await page.goto("/en/crypto?accounts=00000000-0000-0000-0000-000000000000");
  await expect(page.getByText("E2EAAA")).toHaveCount(0);
});

test("platform filter: the dialog picks several platforms and clears them", async ({
  page,
}) => {
  const beta = await seed();
  await page.goto("/en/crypto");
  await page.getByRole("button", { name: "Filters" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("E2E Alpha").click();
  await dialog.getByText("E2E Beta").click();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(
    new RegExp(`accounts=${u.accountId}(,|%2C)${beta}`),
  );
  await expect(page.getByText(/Total \(USD\)/)).toContainText("400");
  // The dropdown reads the same state.
  await expect(page.getByRole("combobox", { name: "Platform" })).toContainText(
    "2 platforms",
  );

  await page.getByRole("button", { name: /Filters/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Clear" }).click();
  await expect(page).not.toHaveURL(/accounts=/);
  await expect(page.getByRole("combobox", { name: "Platform" })).toContainText(
    "All platforms",
  );
});

test("platform filter: the dialog keeps the platform when other filters change", async ({
  page,
}) => {
  const beta = await seed();
  await page.goto(`/en/crypto?accounts=${beta}`);
  await page.getByRole("button", { name: "Filters" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByText("Asset type")
    .locator("..")
    .locator("label")
    .first()
    .click();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(new RegExp(`accounts=${beta}`));
  await expect(page).toHaveURL(/types=/);
});

test("platform filter: hidden with a single platform", async ({ page }) => {
  await seed();
  await query(
    `delete from investment_txn where account_id <> $1 and user_id=$2`,
    [u.accountId, u.id],
  );
  await page.goto("/en/crypto");
  await expect(page.getByRole("combobox", { name: "Platform" })).toHaveCount(0);
  await page.getByRole("button", { name: "Filters" }).click();
  await expect(page.getByRole("dialog").getByText("Platform")).toHaveCount(0);
});

for (const base of ["/en/crypto", "/en/investments"]) {
  test(`${base}: refresh prices sits on the total line`, async ({ page }) => {
    await seed();
    await page.goto(base);
    const total = page.getByText(/Total \(USD\)/);
    const refresh = page.getByRole("button", { name: "Refresh prices" });
    // boundingBox does not wait: the streamed content must be there first.
    await expect(total).toBeVisible();
    await expect(refresh).toBeVisible();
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

for (const [base, txns] of [
  ["/en/crypto", "/en/crypto/transactions"],
  ["/en/investments", "/en/investments/transactions"],
] as const) {
  test(`${base}: with one platform chosen, add transaction starts on it`, async ({
    page,
  }) => {
    const beta = await seed();
    await page.goto(base);
    // Several platforms and no choice: no shortcut.
    await expect(
      page.getByRole("link", { name: "Add transaction" }),
    ).toHaveCount(0);
    await pick(page, "E2E Beta");
    await page.getByRole("link", { name: "Add transaction" }).click();
    await expect(page).toHaveURL(new RegExp(`${txns}\\?.*accountId=${beta}`));
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("select[name=accountId]")).toHaveValue(beta);
    await expect(dialog.getByLabel("Type")).toHaveValue("buy");
  });
}

test("add transaction: the filtered account is the default, else the first", async ({
  page,
}) => {
  const beta = await seed();
  await page.goto(`/en/crypto/transactions?accountId=${beta}`);
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(
    page.getByRole("dialog").locator("select[name=accountId]"),
  ).toHaveValue(beta);
  await page.keyboard.press("Escape");

  // An id that is not ours falls back to the first account.
  await page.goto(
    "/en/crypto/transactions?accountId=00000000-0000-0000-0000-000000000000",
  );
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(
    page.getByRole("dialog").locator("select[name=accountId]"),
  ).not.toHaveValue(beta);
});

for (const base of ["/en/crypto", "/en/investments"]) {
  test(`${base}: refresh prices stays when the filters match nothing`, async ({
    page,
  }) => {
    await seed();
    await page.goto(`${base}?q=zzz-not-held`);
    await expect(page.getByText(/No holdings match/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Refresh prices" }),
    ).toBeVisible();
  });
}
