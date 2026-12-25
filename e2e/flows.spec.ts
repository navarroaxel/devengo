import { expect, test, type Page } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

test("add an expense", async ({ page }) => {
  await page.goto("/en/transactions");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel(/^Amount/).fill("1234.50");
  await page.getByLabel("Description").fill("e2e lunch");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("e2e lunch")).toBeVisible();

  const rows = await query<{ amount: string; currency: string }>(
    `select amount::text, currency from transaction where user_id=$1`,
    [u.id],
  );
  expect(rows).toEqual([{ amount: "-1234.50000000", currency: "ARS" }]);
});

test("pay a bill creates the expense and marks it paid", async ({ page }) => {
  await page.goto("/en/bills");
  await expect(page.getByText("E2E Electricity").first()).toBeVisible();
  await page.getByRole("button", { name: "Pay", exact: true }).first().click();
  await page.getByRole("button", { name: "Confirm payment" }).click();
  await expect(page.getByText("Marked as paid")).toBeVisible();

  // Only the first occurrence (the seeded one) was paid.
  const [occ] = await query<{ status: string; transaction_id: string | null }>(
    `select status, transaction_id from bill_occurrence where id=$1`,
    [u.occurrenceId],
  );
  expect(occ.status).toBe("paid");
  expect(occ.transaction_id).not.toBeNull();
  const [tx] = await query<{ amount: string }>(
    `select amount::text from transaction where user_id=$1`,
    [u.id],
  );
  expect(tx.amount).toBe("-15000.00000000");
});

test("export is scoped to the signed-in user", async ({ page }) => {
  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.tables.accounts.map((a: { name: string }) => a.name)).toEqual([
    "E2E Bank",
  ]);
  expect(JSON.stringify(body)).not.toContain("session_token");
  expect((await page.request.get("/api/export?table=nope")).status()).toBe(400);
});

test("export requires a session", async ({ browser }) => {
  const ctx = await browser.newContext();
  const res = await ctx.request.get("http://localhost:3000/api/export", {
    maxRedirects: 0,
  });
  expect(res.status()).not.toBe(200);
  await ctx.close();
});

test("amount field masks thousands and saves the plain value", async ({
  page,
}) => {
  await page.goto("/es/transactions");
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  const amount = page.getByLabel(/^Monto/);
  await amount.pressSequentially("1234567,5");
  await expect(amount).toHaveValue("1.234.567,5");

  await page.getByLabel("Descripción").fill("e2e mask");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("e2e mask")).toBeVisible();

  const rows = await query<{ amount: string }>(
    `select amount::text from transaction where user_id=$1`,
    [u.id],
  );
  expect(rows).toEqual([{ amount: "-1234567.50000000" }]);
});

test("amount field keeps the caret and ignores bad input while editing", async ({
  page,
}) => {
  await page.goto("/es/transactions");
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  const amount = page.getByLabel(/^Monto/);
  const caret = () =>
    amount.evaluate((el: HTMLInputElement) => el.selectionStart);
  const moveCaret = (n: number) =>
    amount.evaluate(
      (el: HTMLInputElement, pos) => el.setSelectionRange(pos, pos),
      n,
    );

  // A digit typed in the middle stays where it was typed.
  await amount.pressSequentially("1234567");
  await moveCaret(1);
  await amount.pressSequentially("9");
  await expect(amount).toHaveValue("19.234.567");
  expect(await caret()).toBe(2);

  // Forward Delete walks across a group mark instead of getting stuck on it.
  await amount.fill("");
  await amount.pressSequentially("1234567");
  await moveCaret(1);
  await amount.press("Delete");
  await expect(amount).toHaveValue("134.567");
  await amount.press("Delete");
  await expect(amount).toHaveValue("14.567");

  // Letters and a second decimal mark are ignored.
  await amount.fill("");
  await amount.pressSequentially("12,34");
  await moveCaret(1);
  await amount.pressSequentially(",a");
  await expect(amount).toHaveValue("12,34");

  // Starting with the decimal mark gives 0,5 and the next digit goes after the comma.
  await amount.fill("");
  await amount.pressSequentially(",5");
  await expect(amount).toHaveValue("0,5");
});

test("amount field reads pasted amounts without changing their value", async ({
  page,
}) => {
  await page.goto("/es/transactions");
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  const amount = page.getByLabel(/^Monto/);
  const paste = (text: string) =>
    amount.evaluate((el: HTMLInputElement, t) => {
      const data = new DataTransfer();
      data.setData("text", t);
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, text);
  const select = (from: number, to: number) =>
    amount.evaluate(
      (el: HTMLInputElement, [a, b]) => el.setSelectionRange(a, b),
      [from, to],
    );

  // A foreign decimal point is a decimal, not swallowed as a thousand group.
  await amount.focus();
  await paste("1234.56");
  await expect(amount).toHaveValue("1.234,56");

  // A fragment with no integer part is appended as a fraction, not as a digit.
  await amount.fill("");
  await amount.pressSequentially("12");
  await paste(",5");
  await expect(amount).toHaveValue("12,5");

  // Zeros of a pasted fragment survive inside the decimals.
  await amount.fill("");
  await amount.pressSequentially("12,3");
  await paste("05");
  await expect(amount).toHaveValue("12,305");

  // A pasted mark does not move the decimal point that is already there.
  await amount.fill("");
  await amount.pressSequentially("12,34");
  await select(1, 1);
  await paste(",5");
  await expect(amount).toHaveValue("152,34");
});

test("a transfer can only have its description edited, on both legs", async ({
  page,
}) => {
  const [savings] = await query<{ id: string }>(
    `insert into finance_account(id,user_id,name,type,currency) values(gen_random_uuid(),$1,'E2E Savings','bank','ARS') returning id`,
    [u.id],
  );
  const [out] = await query<{ id: string }>(
    `insert into transaction(user_id,date,account_id,amount,currency,description) values($1,current_date,$2,-500,'ARS','e2e move') returning id`,
    [u.id, u.accountId],
  );
  const [inn] = await query<{ id: string }>(
    `insert into transaction(user_id,date,account_id,amount,currency,description) values($1,current_date,$2,500,'ARS','e2e move') returning id`,
    [u.id, savings.id],
  );
  await query(
    `insert into transfer(user_id,from_transaction_id,to_transaction_id) values($1,$2,$3)`,
    [u.id, out.id, inn.id],
  );

  await page.goto("/en/transactions");
  await page
    .getByRole("row", { name: /e2e move/ })
    .first()
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Edit transfer" }),
  ).toBeVisible();
  await page.getByLabel("Description").fill("e2e renamed");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("e2e renamed").first()).toBeVisible();

  const legs = await query<{ description: string; amount: string }>(
    `select description, amount::text from transaction where user_id=$1 order by amount`,
    [u.id],
  );
  expect(legs).toEqual([
    { description: "e2e renamed", amount: "-500.00000000" },
    { description: "e2e renamed", amount: "500.00000000" },
  ]);
});

test("phone quick-add menu opens the expense form from any page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/bills");
  await page.getByRole("button", { name: "Quick add" }).click();
  await page.getByRole("link", { name: "Transaction", exact: true }).click();
  await expect(page.getByLabel(/^Amount/)).toBeVisible();
  // The flag is dropped from the URL so a refresh doesn't reopen the form.
  await expect(page).not.toHaveURL(/new=1/);
});

test("phone quick-add menu opens the investment form", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/bills");
  await page.getByRole("button", { name: "Quick add" }).click();
  await page.getByRole("link", { name: "Investment", exact: true }).click();
  await expect(page).toHaveURL(/\/investments\/transactions/);
  // The page has an always-visible "Instrument" filter, so look inside the dialog.
  await expect(page.getByRole("dialog").getByLabel("Quantity")).toBeVisible();
  await expect(page).not.toHaveURL(/new=1/);
});

test("phone quick-add goes straight to the form where the intent is clear", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/en/transactions");
  await page.getByRole("link", { name: "Transaction", exact: true }).click();
  await expect(page.getByLabel(/^Amount/)).toBeVisible();

  // Crypto: a deposit, so the type starts as deposit and not buy.
  await page.goto("/en/crypto");
  await page.getByRole("link", { name: "Crypto deposit" }).click();
  await expect(page.getByLabel("Type")).toHaveValue("deposit");
  await expect(page).not.toHaveURL(/new=/);

  // Crypto earn has its own deposits: it keeps the menu.
  await page.goto("/en/crypto/earn");
  await expect(page.getByRole("button", { name: "Quick add" })).toBeVisible();
});

// Ctrl+K pressed right after load can land before React has attached the
// shortcut, so retry until the palette is really open. By placeholder: the
// combobox role also matches the native selects of the investment pages.
async function openPalette(page: Page) {
  const box = page.getByPlaceholder(/^Search transactions/);
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(box).toBeVisible({ timeout: 1_000 });
  }).toPass();
  return box;
}

test("global search finds a bill and jumps to a page", async ({ page }) => {
  await page.goto("/en/dashboard");
  // Chromium on Linux: the hint says Ctrl, not the Apple key.
  await expect(page.getByRole("button", { name: "Search" })).toContainText(
    "Ctrl K",
  );
  const box = await openPalette(page);
  await box.fill("electri");
  await expect(
    page.getByRole("option", { name: /E2E Electricity/ }),
  ).toBeVisible();

  await box.fill("add trans");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(/^Amount/)).toBeVisible();
});

test("global search actions open the investment and crypto deposit forms", async ({
  page,
}) => {
  const run = async (text: string) => {
    await page.goto("/en/dashboard");
    const box = await openPalette(page);
    await box.fill(text);
    await page.keyboard.press("Enter");
  };

  await run("add invest");
  await expect(page).toHaveURL(/\/investments\/transactions/);
  await expect(page.getByRole("dialog").getByLabel("Quantity")).toBeVisible();

  await run("add crypto");
  await expect(page).toHaveURL(/\/crypto/);
  await expect(page.getByRole("dialog").getByLabel("Type")).toHaveValue(
    "deposit",
  );
});

test("holdings: close a position at the last price, warned when it is old", async ({
  page,
}) => {
  const user = await loginAsTestUser(page.context());
  try {
    const seed = async (symbol: string, daysOld: number) => {
      const [ins] = await query<{ id: string }>(
        `insert into instrument(user_id,symbol,name,type,currency,market) values($1,$2,'E2E','stock','ARS','BYMA') returning id`,
        [user.id, symbol],
      );
      await query(
        `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2026-01-05','buy',10,100,0,-1000,'ARS')`,
        [user.id, user.accountId, ins.id],
      );
      await query(
        `insert into price(instrument_id,date,close,currency,source) values($1,(now() at time zone 'America/Argentina/Buenos_Aires')::date - $2::int,150,'ARS','e2e')`,
        [ins.id, daysOld],
      );
    };
    await seed("E2EFRESH", 0);
    await seed("E2EOLD", 30);

    await page.goto("/en/investments");
    const dialog = page.getByRole("dialog");

    // Fresh price: the shortcut fills it, no warning, and the sale closes the row.
    const fresh = page.getByRole("row", { name: /E2EFRESH/ });
    // Each cross names its own position, and both icon buttons show the hand.
    const cross = fresh.getByRole("button", {
      name: "Close E2EFRESH position",
    });
    await expect(cross).toHaveCSS("cursor", "pointer");
    await expect(
      fresh.getByRole("button", { name: "More actions for E2EFRESH" }),
    ).toHaveCSS("cursor", "pointer");
    await cross.click();
    await expect(dialog.getByText(/may not match the market/)).toHaveCount(0);

    // Selling more than held is announced and tied to the field.
    await dialog.getByLabel("Quantity").fill("99");
    await dialog.getByRole("button", { name: /Use last price/ }).click();
    await dialog.getByRole("button", { name: "Sell", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("up to 10");
    await expect(dialog.getByLabel("Quantity")).toHaveAccessibleDescription(
      /up to 10/,
    );
    // Padded quantity previews instead of crashing; "150." is flagged, not sent.
    await dialog.getByLabel("Quantity").fill(" 3 ");
    await dialog.getByLabel(/^Price/).fill("150");
    await expect(dialog.getByText(/Cash effect/)).toContainText("450");
    await dialog.getByLabel(/^Price/).fill("150.");
    await dialog.getByRole("button", { name: "Sell", exact: true }).click();
    await expect(dialog.getByLabel(/^Price/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await dialog.getByRole("button", { name: /Whole position/ }).click();
    await dialog.getByRole("button", { name: /Use last price/ }).click();
    // No padding zeros from the 8-decimal stored price.
    await expect(dialog.getByLabel(/^Price/)).toHaveValue("150");
    await dialog.getByRole("button", { name: "Sell", exact: true }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(page.getByRole("row", { name: /E2EFRESH/ })).toHaveCount(0);
    const [sale] = await query<{ q: string; a: string }>(
      `select quantity::text q, amount::text a from investment_txn where user_id=$1 and type='sell'`,
      [user.id],
    );
    expect(sale).toEqual({ q: "10.00000000", a: "1500.00000000" });

    // Old price: still offered, with the warning.
    await page
      .getByRole("row", { name: /E2EOLD/ })
      .getByRole("button", { name: "Close E2EOLD position" })
      .click();
    await expect(dialog.getByText(/may not match the market/)).toBeVisible();
    await expect(dialog.getByLabel(/^Price/)).toHaveAccessibleDescription(
      /may not match the market/,
    );
  } finally {
    await user.cleanup();
  }
});

test("a sale the position can't cover is not kept", async ({ page }) => {
  const user = await loginAsTestUser(page.context());
  try {
    const [ins] = await query<{ id: string }>(
      `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2ESELL','E2E','stock','ARS','BYMA') returning id`,
      [user.id],
    );
    const add = (type: string, qty: number) =>
      query(
        `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2026-01-05',$4,$5,100,0,$6,'ARS')`,
        [
          user.id,
          user.accountId,
          ins.id,
          type,
          qty,
          qty * 100 * (type === "buy" ? -1 : 1),
        ],
      );
    await add("buy", 10);
    // The sale another tab stored first: 7 of the 10.
    await add("sell", 7);
    const sells = async () =>
      (
        await query<{ q: string }>(
          `select quantity::text q from investment_txn where user_id=$1 and type='sell' order by quantity`,
          [user.id],
        )
      ).map((r) => r.q);

    const sell = async (qty: string) => {
      await page.goto("/en/investments/transactions?new=1");
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Type").selectOption("sell");
      await dialog.getByPlaceholder(/^Search/).fill("E2ESELL");
      // The list is portalled out of the dialog.
      await page.getByRole("option", { name: /E2ESELL/ }).click();
      await dialog.getByLabel("Quantity").fill(qty);
      await dialog.getByLabel(/^Price/).fill("100");
      await dialog.getByRole("button", { name: "Save" }).click();
    };

    // 7 more would sell 14 of 10: refused, and nothing is left behind.
    await sell("7");
    await expect(page.getByText(/you hold less than that now/)).toBeVisible();
    expect(await sells()).toEqual(["7.00000000"]);

    // What is really left (3) still sells.
    await sell("3");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    expect(await sells()).toEqual(["3.00000000", "7.00000000"]);
  } finally {
    await user.cleanup();
  }
});

test("an edited sale is held to the position too, and the holdings dialog says why", async ({
  page,
}) => {
  const user = await loginAsTestUser(page.context());
  try {
    const [ins] = await query<{ id: string }>(
      `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2EEDIT','E2E','stock','ARS','BYMA') returning id`,
      [user.id],
    );
    const add = (type: string, qty: number) =>
      query(
        `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2026-01-05',$4,$5,100,0,$6,'ARS')`,
        [
          user.id,
          user.accountId,
          ins.id,
          type,
          qty,
          qty * 100 * (type === "buy" ? -1 : 1),
        ],
      );
    await add("buy", 10);
    await add("sell", 3);
    const sells = async () =>
      (
        await query<{ q: string }>(
          `select quantity::text q from investment_txn where user_id=$1 and type='sell' order by quantity`,
          [user.id],
        )
      ).map((r) => r.q);

    // Editing the sale of 3 up to 11 would sell more than the 10 bought.
    await page.goto("/en/investments/transactions");
    await page
      .getByRole("row", { name: /Sell.*E2EEDIT/ })
      .getByRole("button", { name: "Edit" })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Quantity").fill("11");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/you hold less than that now/)).toBeVisible();
    expect(await sells()).toEqual(["3.00000000"]);

    // The holdings dialog loaded with 7 held; a sale from another tab lands
    // first, so the server refuses this one with the same reason.
    await page.goto("/en/investments");
    await page
      .getByRole("row", { name: /E2EEDIT/ })
      .getByRole("button", { name: "Close E2EEDIT position" })
      .click();
    await add("sell", 5);
    await dialog.getByLabel(/^Price/).fill("100");
    await dialog.getByRole("button", { name: "Sell", exact: true }).click();
    await expect(page.getByText(/you hold less than that now/)).toBeVisible();
    expect(await sells()).toEqual(["3.00000000", "5.00000000"]);
  } finally {
    await user.cleanup();
  }
});

test("moving a sale to another instrument keeps the original until it fits", async ({
  page,
}) => {
  const user = await loginAsTestUser(page.context());
  try {
    const seed = async (symbol: string, bought: number, sold: number) => {
      const [ins] = await query<{ id: string }>(
        `insert into instrument(user_id,symbol,name,type,currency,market) values($1,$2,'E2E','stock','ARS','BYMA') returning id`,
        [user.id, symbol],
      );
      const add = (type: string, qty: number) =>
        query(
          `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2026-01-05',$4,$5,100,0,$6,'ARS')`,
          [
            user.id,
            user.accountId,
            ins.id,
            type,
            qty,
            qty * 100 * (type === "buy" ? -1 : 1),
          ],
        );
      await add("buy", bought);
      if (sold) await add("sell", sold);
    };
    await seed("E2EFROM", 10, 7);
    // The sale came from an import: its dedupe key and batch must survive a move.
    const [batch] = await query<{ id: string }>(
      `insert into import_batch(user_id,source,filename,rows_total) values($1,'xtb','e2e.csv',1) returning id`,
      [user.id],
    );
    await query(
      `update investment_txn set external_ref='e2e-ref-1', import_batch_id=$2 where user_id=$1 and type='sell'`,
      [user.id, batch.id],
    );
    await seed("E2EFULL", 1, 0);
    await seed("E2EROOM", 10, 0);
    const sells = async () =>
      query<{ s: string; q: string }>(
        `select i.symbol s, t.quantity::text q from investment_txn t join instrument i on i.id=t.instrument_id where t.user_id=$1 and t.type='sell' order by i.symbol`,
        [user.id],
      );

    const move = async (to: string) => {
      await page.goto("/en/investments/transactions");
      await page
        .getByRole("row", { name: /Sell.*E2EFROM|Sell.*E2EFULL|Sell.*E2EROOM/ })
        .getByRole("button", { name: "Edit" })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog.getByPlaceholder(/^Search/).fill(to);
      await page.getByRole("option", { name: new RegExp(to) }).click();
      await dialog.getByRole("button", { name: "Save" }).click();
    };

    // 7 don't fit in a position that has bought 1: refused, the sale stays.
    await move("E2EFULL");
    await expect(page.getByText(/you hold less than that now/)).toBeVisible();
    expect(await sells()).toEqual([{ s: "E2EFROM", q: "7.00000000" }]);

    // They fit where 10 were bought: the sale moves, nothing is left behind.
    await move("E2EROOM");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    expect(await sells()).toEqual([{ s: "E2EROOM", q: "7.00000000" }]);
    const meta = await query<{ ref: string; batch: string }>(
      `select external_ref ref, import_batch_id::text batch from investment_txn where user_id=$1 and type='sell'`,
      [user.id],
    );
    expect(meta).toEqual([{ ref: "e2e-ref-1", batch: batch.id }]);
  } finally {
    await user.cleanup();
  }
});

test("fixing the price of a sale in an already short position is allowed", async ({
  page,
}) => {
  const user = await loginAsTestUser(page.context());
  try {
    const [ins] = await query<{ id: string }>(
      `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2ESHORT','E2E','stock','ARS','BYMA') returning id`,
      [user.id],
    );
    const add = (type: string, qty: number, date: string) =>
      query(
        `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,$4,$5,$6,100,0,$7,'ARS')`,
        [
          user.id,
          user.accountId,
          ins.id,
          date,
          type,
          qty,
          qty * 100 * (type === "buy" ? -1 : 1),
        ],
      );
    // 10 bought, 14 sold: short from a partial import.
    await add("buy", 10, "2026-01-05");
    await add("sell", 7, "2026-01-06");
    await add("sell", 7, "2026-01-07");

    await page.goto("/en/investments/transactions");
    await page
      .getByRole("row", { name: /2026-01-07.*Sell.*E2ESHORT/ })
      .getByRole("button", { name: "Edit" })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/^Price/).fill("120");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const [row] = await query<{ p: string; q: string }>(
      `select price::text p, quantity::text q from investment_txn where user_id=$1 and date='2026-01-07'`,
      [user.id],
    );
    expect(row).toEqual({ p: "120.00000000", q: "7.00000000" });
  } finally {
    await user.cleanup();
  }
});

test("saving an edit of a sale that no longer exists says so", async ({
  page,
}) => {
  const user = await loginAsTestUser(page.context());
  try {
    const [ins] = await query<{ id: string }>(
      `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2EGONE','E2E','stock','ARS','BYMA') returning id`,
      [user.id],
    );
    for (const [type, qty, amount] of [
      ["buy", 10, -1000],
      ["sell", 3, 300],
    ] as const) {
      await query(
        `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,'2026-01-05',$4,$5,100,0,$6,'ARS')`,
        [user.id, user.accountId, ins.id, type, qty, amount],
      );
    }
    await page.goto("/en/investments/transactions");
    await page
      .getByRole("row", { name: /Sell.*E2EGONE/ })
      .getByRole("button", { name: "Edit" })
      .click();
    const dialog = page.getByRole("dialog");
    // Another tab moved or deleted it while this editor stayed open.
    await query(`delete from investment_txn where user_id=$1 and type='sell'`, [
      user.id,
    ]);
    await dialog.getByLabel(/^Price/).fill("120");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Could not save")).toBeVisible();
    await expect(page.getByText("Saved", { exact: true })).toHaveCount(0);
  } finally {
    await user.cleanup();
  }
});

test("card instalments: cents differences, stopped purchases and finished ones", async ({
  page,
}) => {
  const user = await loginAsTestUser(page.context());
  try {
    const month = (offset: number) => {
      const d = new Date();
      d.setUTCDate(15);
      d.setUTCMonth(d.getUTCMonth() + offset);
      return d.toISOString().slice(0, 10);
    };
    const charge = (date: string, description: string, amount: number) =>
      query(
        `insert into "transaction"(user_id,account_id,date,amount,currency,description) values($1,$2,$3,$4,'ARS',$5)`,
        [user.id, user.accountId, date, amount, description],
      );
    // First instalment 4 cents above the rest: still one purchase, and over.
    await charge(month(-6), "E2EDONE (1/3)", -37518.57);
    await charge(month(-5), "E2EDONE (2/3)", -37518.53);
    await charge(month(-4), "E2EDONE (3/3)", -37518.53);
    // Stopped long ago while newer statements came in: nothing projected.
    await charge(month(-14), "E2ESTOPPED (11/25)", -3490);
    // Live: instalment 2 of 4 this past month.
    await charge(month(-1), "E2ELIVE (1/4)", -1000);
    await charge(month(0), "E2ELIVE (2/4)", -1000);

    await page.goto("/en/bills/installments");
    const purchases = page.getByRole("table").last();
    await expect(purchases.getByText("E2ELIVE")).toBeVisible();
    await expect(purchases.getByText("2 instalments")).toBeVisible();
    await expect(page.getByText("E2EDONE")).toHaveCount(0);
    await expect(page.getByText("E2ESTOPPED")).toHaveCount(0);
  } finally {
    await user.cleanup();
  }
});

test("performance: portfolio against the index over time, with the table rows", async ({
  context,
  page,
}) => {
  const user = await loginAsTestUser(context);
  try {
    const mk = async (sym: string, type: string, div = 1) =>
      (
        await query<{ id: string }>(
          `insert into instrument(user_id,symbol,name,type,currency,market,price_divisor) values($1,$2,$2,$3,'USD','X',$4) returning id`,
          [user.id, sym, type, div],
        )
      )[0].id;
    const stock = await mk("E2ESTK", "stock");
    const bond = await mk("E2EBD", "bond", 100);
    const buy = (i: string, date: string, qty: number, px: number, div = 1) =>
      query(
        `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,$4,'buy',$5,$6,0,$7,'USD')`,
        [user.id, user.accountId, i, date, qty, px, -(qty * px) / div],
      );
    await buy(stock, "2026-03-10", 10, 100);
    await buy(bond, "2026-05-10", 1000, 90, 100);
    await query(
      `insert into price(instrument_id,date,close,currency,source) values($1,'2026-12-17',130,'USD','e2e-tmp'),($2,'2026-12-17',95,'USD','e2e-tmp')`,
      [stock, bond],
    );
    // Always upcoming, whatever day the suite runs.
    const due = new Date(Date.now() + 400 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await query(
      `insert into bond_cashflow(instrument_id,date,interest_per_100,amortization_per_100) values($1,$2,2.5,100)`,
      [bond, due],
    );
    await page.goto("/en/investments/performance");
    await expect(
      page.getByRole("heading", {
        name: /portfolio and the S&P 500 over time/,
      }),
    ).toBeVisible();
    await expect(page.getByRole("img", { name: /Net invested/ })).toBeVisible();
    // The chart can be narrowed to either side of variable vs fixed income.
    await page.getByRole("button", { name: "Fixed income" }).click();
    await expect(
      page.getByRole("img", { name: /over time, Fixed income:/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Variable income" }).click();
    await expect(
      page.getByRole("img", { name: /over time, Variable income:/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "All", exact: true }).click();
    // Variable and fixed income, and the bond held to maturity.
    for (const row of [
      "Variable income",
      "Fixed income",
      "Fixed income to maturity",
    ])
      await expect(
        page.getByRole("cell", { name: row, exact: true }),
      ).toBeVisible();
  } finally {
    await user.cleanup();
  }
});

// The stored benchmark series is one global row (SPY): these tests swap it for
// their own and put the real one back. None of them may reach Yahoo, which is
// what they check: a view that should not download leaves the row untouched.
type SeriesRow = {
  symbol: string;
  from_date: string;
  fetched_on: string;
  closes: unknown;
  retry_after: string | null;
  created_at: string;
  updated_at: string;
};

async function withBenchmarkRow(
  fixture: Omit<SeriesRow, "symbol" | "created_at" | "updated_at">,
  run: (readRow: () => Promise<Record<string, string | null>>) => Promise<void>,
) {
  const saved = (
    await query<SeriesRow>(
      `select symbol, from_date::text, fetched_on::text, closes, retry_after::text, created_at::text, updated_at::text from benchmark_series where symbol='SPY'`,
      [],
    )
  )[0];
  // Inside the try: if the fixture cannot be inserted, the real row still
  // goes back.
  try {
    await query(`delete from benchmark_series where symbol='SPY'`, []);
    await query(
      `insert into benchmark_series(symbol,from_date,fetched_on,closes,retry_after) values('SPY',$1,$2,$3::jsonb,$4)`,
      [
        fixture.from_date,
        fixture.fetched_on,
        JSON.stringify(fixture.closes),
        fixture.retry_after,
      ],
    );
    await run(async () => {
      const [r] = await query<Record<string, string | null>>(
        `select fetched_on::text f, retry_after::text r, updated_at::text u, jsonb_array_length(closes)::text n from benchmark_series where symbol='SPY'`,
        [],
      );
      return r;
    });
  } finally {
    await query(`delete from benchmark_series where symbol='SPY'`, []);
    if (saved)
      await query(
        `insert into benchmark_series(symbol,from_date,fetched_on,closes,retry_after,created_at,updated_at) values('SPY',$1,$2,$3::jsonb,$4,$5,$6)`,
        [
          saved.from_date,
          saved.fetched_on,
          JSON.stringify(saved.closes),
          saved.retry_after,
          saved.created_at,
          saved.updated_at,
        ],
      );
  }
}

const businessToday = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
const dayOffset = (days: number) =>
  new Date(Date.parse(`${businessToday()}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

async function seedPerformanceUser(user: TestUser) {
  const stock = (
    await query<{ id: string }>(
      `insert into instrument(user_id,symbol,name,type,currency,market) values($1,'E2EBM','E2EBM','stock','USD','X') returning id`,
      [user.id],
    )
  )[0].id;
  await query(
    `insert into investment_txn(user_id,account_id,instrument_id,date,type,quantity,price,fees,amount,currency) values($1,$2,$3,$4,'buy',10,100,0,-1000,'USD')`,
    [user.id, user.accountId, stock, dayOffset(-60)],
  );
  await query(
    `insert into price(instrument_id,date,close,currency,source) values($1,$2,130,'USD','e2e-tmp')`,
    [stock, businessToday()],
  );
}

const SERIES = [
  { date: dayOffset(-60), close: "400" },
  { date: dayOffset(-30), close: "410" },
  { date: businessToday(), close: "420" },
];

test.describe("benchmark series store", () => {
  // The row is shared by every session on this database for the length of a
  // test, and a hard kill mid-run would leave the fixture in its place: only
  // ever do that on a local database, never a shared or remote one.
  test.skip(
    !/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? ""),
    "replaces the global SPY row: needs a local database",
  );

  const view = async (page: Page) => {
    await page.goto("/en/investments/performance");
    await expect(
      page.getByRole("heading", {
        name: /portfolio and the S&P 500 over time/,
      }),
    ).toBeVisible();
  };

  test("a series fetched today is served without downloading", async ({
    context,
    page,
  }) => {
    const user = await loginAsTestUser(context);
    try {
      await seedPerformanceUser(user);
      await withBenchmarkRow(
        {
          from_date: "2015-01-01",
          fetched_on: businessToday(),
          closes: SERIES,
          retry_after: null,
        },
        async (readRow) => {
          const before = await readRow();
          await view(page);
          // Three closes: a download would have replaced them with years.
          expect(await readRow()).toEqual(before);
          expect(before.n).toBe("3");
        },
      );
    } finally {
      await user.cleanup();
    }
  });

  test("a stale series under a live claim is served, not refreshed", async ({
    context,
    page,
  }) => {
    const user = await loginAsTestUser(context);
    try {
      await seedPerformanceUser(user);
      await withBenchmarkRow(
        {
          from_date: "2015-01-01",
          fetched_on: dayOffset(-1),
          closes: SERIES,
          retry_after: new Date(Date.now() + 5 * 60_000).toISOString(),
        },
        async (readRow) => {
          const before = await readRow();
          await view(page);
          expect(await readRow()).toEqual(before);
        },
      );
    } finally {
      await user.cleanup();
    }
  });

  test("an empty placeholder holding the claim is left alone", async ({
    context,
    page,
  }) => {
    const user = await loginAsTestUser(context);
    try {
      await seedPerformanceUser(user);
      await withBenchmarkRow(
        {
          from_date: "2015-01-01",
          fetched_on: "1970-01-01",
          closes: [],
          retry_after: new Date(Date.now() + 5 * 60_000).toISOString(),
        },
        async (readRow) => {
          const before = await readRow();
          // The page renders with no comparison rather than failing.
          await view(page);
          expect(await readRow()).toEqual(before);
          expect(before.n).toBe("0");
        },
      );
    } finally {
      await user.cleanup();
    }
  });
});
