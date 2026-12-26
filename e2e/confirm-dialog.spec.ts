import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

// The page filters to the current month in the business timezone, so a fixture
// dated with the database's UTC date can fall outside it near month end.
const businessToday = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

// The click can land before React hydrates and then does nothing, so retry it
// until the dialog is really there.
async function openDelete(page: Page, row: Locator) {
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    if (!(await dialog.isVisible())) {
      await row.getByRole("button", { name: "Delete" }).click();
    }
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  return dialog;
}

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
     values ($1, $2, $3, -10, 'ARS', 'e2e confirm me')`,
    [u.id, u.accountId, businessToday()],
  );
  // A native confirm() would fire this handler; the test fails if it does.
  page.on("dialog", () => {
    throw new Error("native dialog opened");
  });

  await page.goto("/en/transactions");
  const row = page.getByRole("row", { name: /e2e confirm me/ });

  // Cancel button: nothing is deleted.
  const dialog = await openDelete(page, row);
  await expect(dialog).toContainText("Delete this transaction?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await count()).toBe("1");

  // Escape counts as cancel too.
  await openDelete(page, row);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await count()).toBe("1");

  // Confirm: the row goes away.
  await openDelete(page, row);
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(row).toHaveCount(0);
  expect(await count()).toBe("0");
});

test("a pending confirmation is cancelled when the user navigates back", async ({
  page,
}) => {
  await query(
    `insert into transaction (user_id, account_id, date, amount, currency, description)
     values ($1, $2, $3, -10, 'ARS', 'e2e stale confirm')`,
    [u.id, u.accountId, businessToday()],
  );
  // Client-side navigation keeps the provider mounted, as in real use.
  await page.goto("/en/dashboard");
  await page
    .getByRole("link", { name: "Transactions", exact: true })
    .first()
    .click();
  const row = page.getByRole("row", { name: /e2e stale confirm/ });
  const dialog = await openDelete(page, row);

  await page.goBack();
  await expect(page).toHaveURL(/\/en\/dashboard/);
  await expect(dialog).toHaveCount(0);
  expect(await count()).toBe("1");

  // Going forward again must not resurrect or run the old confirmation.
  await page.goForward();
  await expect(row).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await count()).toBe("1");
});

test("leaving by link drops the pending confirmation for good", async ({
  page,
}) => {
  await query(
    `insert into transaction (user_id, account_id, date, amount, currency, description)
     values ($1, $2, $3, -10, 'ARS', 'e2e link confirm')`,
    [u.id, u.accountId, businessToday()],
  );
  await page.goto("/en/transactions");
  const row = page.getByRole("row", { name: /e2e link confirm/ });
  const dialog = await openDelete(page, row);

  // The overlay blocks real clicks, so fire the links from script. Both are
  // client-side navigations: the provider stays mounted the whole time.
  const go = (href: string) =>
    page.evaluate(
      (h) =>
        document.querySelector<HTMLAnchorElement>(`a[href="${h}"]`)?.click(),
      href,
    );
  await go("/en/dashboard");
  await expect(page).toHaveURL(/\/en\/dashboard/);
  await expect(dialog).toHaveCount(0);

  await go("/en/transactions");
  // Server-rendered page: give it room when the machine is busy.
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect(dialog).toHaveCount(0);
  expect(await count()).toBe("1");
});
