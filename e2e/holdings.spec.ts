import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser, openDialog } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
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
    await openDialog(page, cross);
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
    await openDialog(
      page,
      page
        .getByRole("row", { name: /E2EOLD/ })
        .getByRole("button", { name: "Close E2EOLD position" }),
    );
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
    const dialog = await openDialog(
      page,
      page
        .getByRole("row", { name: /Sell.*E2EEDIT/ })
        .getByRole("button", { name: "Edit" }),
    );
    await dialog.getByLabel("Quantity").fill("11");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/you hold less than that now/)).toBeVisible();
    expect(await sells()).toEqual(["3.00000000"]);

    // The holdings dialog loaded with 7 held; a sale from another tab lands
    // first, so the server refuses this one with the same reason.
    await page.goto("/en/investments");
    await openDialog(
      page,
      page
        .getByRole("row", { name: /E2EEDIT/ })
        .getByRole("button", { name: "Close E2EEDIT position" }),
    );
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
      const dialog = await openDialog(
        page,
        page
          .getByRole("row", {
            name: /Sell.*E2EFROM|Sell.*E2EFULL|Sell.*E2EROOM/,
          })
          .getByRole("button", { name: "Edit" }),
      );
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
    const dialog = await openDialog(
      page,
      page
        .getByRole("row", { name: /2026-01-07.*Sell.*E2ESHORT/ })
        .getByRole("button", { name: "Edit" }),
    );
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
    const dialog = await openDialog(
      page,
      page
        .getByRole("row", { name: /Sell.*E2EGONE/ })
        .getByRole("button", { name: "Edit" }),
    );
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
