import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

const count = async () =>
  (
    await query<{ n: string }>(
      `select count(*)::text as n from transaction where user_id=$1`,
      [u.id],
    )
  )[0].n;

test("deleting asks in an in-page dialog, never a native prompt", async ({
  page,
}) => {
  await query(
    `insert into transaction (user_id, account_id, date, amount, currency, description)
     values ($1, $2, current_date, -10, 'ARS', 'e2e confirm me')`,
    [u.id, u.accountId],
  );
  // A native confirm() would fire this handler; the test fails if it does.
  page.on("dialog", () => {
    throw new Error("native dialog opened");
  });

  await page.goto("/en/transactions");
  const row = page.getByRole("row", { name: /e2e confirm me/ });

  // Cancel button: nothing is deleted.
  await row.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete this transaction?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await count()).toBe("1");

  // Escape counts as cancel too.
  await row.getByRole("button", { name: "Delete" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await count()).toBe("1");

  // Confirm: the row goes away.
  await row.getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(row).toHaveCount(0);
  expect(await count()).toBe("0");
});
