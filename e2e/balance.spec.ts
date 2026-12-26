import { expect, test, type Page } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

const today = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

async function move(amount: number, description: string) {
  await query(
    `insert into transaction(user_id,date,account_id,amount,currency,description) values($1,$2,$3,$4,'ARS',$5)`,
    [u.id, today(), u.accountId, amount, description],
  );
}

// A click right after load can land before React has attached its handler, so
// retry until the dialog is really open.
async function openAdjustDialog(page: Page) {
  const row = page.getByRole("row", { name: /E2E Bank/ });
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await row.getByRole("button", { name: "Adjust balance" }).click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  return dialog;
}

const adjustments = () =>
  query<{ amount: string; category_id: string | null; is_adjustment: boolean }>(
    `select amount::text, category_id, is_adjustment from transaction where user_id=$1 and is_adjustment`,
    [u.id],
  );

test("adjusting a balance records the difference and leaves reports alone", async ({
  page,
}) => {
  await move(1000, "salary");
  await move(-100, "lunch");
  await page.goto("/en/settings/accounts");
  const row = page.getByRole("row", { name: /E2E Bank/ });
  await expect(row).toContainText("ARS 900.00");

  const dialog = await openAdjustDialog(page);
  await expect(dialog.getByTestId("calculated")).toHaveText("ARS 900.00");
  // Typed before hydration can be lost: retry until the difference shows.
  await expect(async () => {
    await dialog.getByLabel("Real balance").fill("1250");
    await expect(dialog.getByTestId("difference")).toHaveText("ARS 350.00", {
      timeout: 1_000,
    });
  }).toPass();
  await dialog.getByRole("button", { name: "Record adjustment" }).click();
  await expect(row).toContainText("ARS 1,250.00");

  // One movement, flagged, with no category.
  const [adj] = await adjustments();
  expect(Number(adj.amount)).toBe(350);
  expect(adj.category_id).toBeNull();

  // The movements list shows it as an adjustment, not editable.
  await page.goto("/en/transactions?from=&to=");
  const line = page.getByRole("row", { name: /Balance adjustment/ });
  await expect(line).toContainText("Adjustment");
  await expect(line.getByRole("button", { name: "Edit" })).toHaveCount(0);

  // Income and spending stay what was recorded: the 350 is not income.
  const text = await page.locator("main").innerText();
  expect(text).toContain("1,000.00");
  expect(text).not.toContain("1,350.00");
});

test("a balance that moved while the dialog was open is not adjusted", async ({
  page,
}) => {
  await move(500, "salary");
  await page.goto("/en/settings/accounts");
  const row = page.getByRole("row", { name: /E2E Bank/ });
  const dialog = await openAdjustDialog(page);
  await expect(dialog.getByTestId("calculated")).toHaveText("ARS 500.00");

  await move(-50, "coffee"); // elsewhere, meanwhile
  await expect(async () => {
    await dialog.getByLabel("Real balance").fill("800");
    await expect(dialog.getByTestId("difference")).toHaveText("ARS 300.00", {
      timeout: 1_000,
    });
  }).toPass();
  await dialog.getByRole("button", { name: "Record adjustment" }).click();

  // Refused, and the dialog closes: what it showed is out of date.
  await expect(
    page.getByText(/The balance changed while this was open/),
  ).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(await adjustments()).toHaveLength(0);

  // Reopened, it shows the balance as it is now, and the correction goes through.
  await expect(row).toContainText("ARS 450.00");
  await openAdjustDialog(page);
  await expect(dialog.getByTestId("calculated")).toHaveText("ARS 450.00");
  await expect(async () => {
    await dialog.getByLabel("Real balance").fill("800");
    await expect(dialog.getByTestId("difference")).toHaveText("ARS 350.00", {
      timeout: 1_000,
    });
  }).toPass();
  await dialog.getByRole("button", { name: "Record adjustment" }).click();
  await expect(row).toContainText("ARS 800.00");
  expect(await adjustments()).toHaveLength(1);
});

test("the same adjustment sent from two tabs is recorded once", async ({
  page,
  context,
}) => {
  await move(100, "salary");
  const other = await context.newPage();
  const open = async (p: typeof page) => {
    await p.goto("/en/settings/accounts");
    const dialog = await openAdjustDialog(p);
    await expect(dialog.getByTestId("calculated")).toHaveText("ARS 100.00");
    await expect(async () => {
      await dialog.getByLabel("Real balance").fill("300");
      await expect(dialog.getByTestId("difference")).toHaveText("ARS 200.00", {
        timeout: 1_000,
      });
    }).toPass();
    return {
      dialog,
      record: dialog.getByRole("button", { name: "Record adjustment" }),
    };
  };
  const [a, b] = [await open(page), await open(other)];
  await Promise.all([a.record.click(), b.record.click()]);

  // Both answers are in when both dialogs have closed: the winner on success,
  // the loser on its "stale" refusal. Only then is it safe to count rows, so a
  // slow second insert cannot land after the assertion.
  await Promise.all([
    expect(a.dialog).toBeHidden(),
    expect(b.dialog).toBeHidden(),
  ]);
  const rows = await adjustments();
  expect(rows).toHaveLength(1);
  expect(Number(rows[0].amount)).toBe(200);
});

test("deleting the adjustment puts the balance back", async ({ page }) => {
  await move(200, "salary");
  await query(
    `insert into transaction(user_id,date,account_id,amount,currency,description,is_adjustment) values($1,$2,$3,75,'ARS','Balance adjustment',true)`,
    [u.id, today(), u.accountId],
  );
  await page.goto("/en/settings/accounts");
  await expect(page.getByRole("row", { name: /E2E Bank/ })).toContainText(
    "ARS 275.00",
  );

  await page.goto("/en/transactions?from=&to=");
  const adjustmentRow = page.getByRole("row", { name: /Balance adjustment/ });
  const dialog = page.getByRole("dialog");
  // The click can land before hydration and do nothing: retry until the dialog opens.
  await expect(async () => {
    if (!(await dialog.isVisible())) {
      await adjustmentRow.getByRole("button", { name: "Delete" }).click();
    }
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(
    page.getByRole("row", { name: /Balance adjustment/ }),
  ).toHaveCount(0);

  await page.goto("/en/settings/accounts");
  await expect(page.getByRole("row", { name: /E2E Bank/ })).toContainText(
    "ARS 200.00",
  );
});

test("accounts whose balance is not just their movements cannot be adjusted", async ({
  page,
}) => {
  await query(
    `insert into finance_account(id,user_id,name,type,currency) values(gen_random_uuid(),$1,'E2E Broker','broker','USD')`,
    [u.id],
  );
  await page.goto("/en/settings/accounts");
  const row = page.getByRole("row", { name: /E2E Broker/ });
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: "Adjust balance" })).toHaveCount(
    0,
  );
});
