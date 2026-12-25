import { expect, test } from "@playwright/test";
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

  await row.getByRole("button", { name: "Adjust balance" }).click();
  const dialog = page.getByRole("dialog");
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
  await page.goto("/en/transactions");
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
  await row.getByRole("button", { name: "Adjust balance" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("calculated")).toHaveText("ARS 500.00");

  await move(-50, "coffee"); // elsewhere, meanwhile
  await expect(async () => {
    await dialog.getByLabel("Real balance").fill("800");
    await expect(dialog.getByTestId("difference")).toHaveText("ARS 300.00", {
      timeout: 1_000,
    });
  }).toPass();
  await dialog.getByRole("button", { name: "Record adjustment" }).click();

  await expect(
    page.getByText(/The balance changed while this was open/),
  ).toBeVisible();
  expect(await adjustments()).toHaveLength(0);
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

  await page.goto("/en/transactions");
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("row", { name: /Balance adjustment/ })
    .getByRole("button", { name: "Delete" })
    .click();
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
