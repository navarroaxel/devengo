import { expect, test, type Page } from "@playwright/test";
import { loginAsTestUser, type TestUser } from "./helpers";

// A link clicked while Next is still prefetching its routes can change the URL
// and never swap the page (seen ~1 in 100 runs; 0 in 300 once the network is
// quiet). Phone users can hit it too: the fix, if any, is upstream.
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
}

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

test("phone quick-add menu opens the expense form from any page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/bills");
  await settle(page);
  await page.getByRole("button", { name: "Quick add" }).click();
  await settle(page);
  await page.getByRole("link", { name: "Transaction", exact: true }).click();
  await expect(page.getByLabel(/^Amount/)).toBeVisible();
  // The flag is dropped from the URL so a refresh doesn't reopen the form.
  await expect(page).not.toHaveURL(/new=1/);
});

test("phone quick-add menu opens the investment form", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/bills");
  await settle(page);
  await page.getByRole("button", { name: "Quick add" }).click();
  await settle(page);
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
  await settle(page);
  await page.getByRole("link", { name: "Transaction", exact: true }).click();
  await expect(page.getByLabel(/^Amount/)).toBeVisible();

  // On a list that is already open, the filters stay.
  await page.goto("/en/investments/transactions?type=buy");
  await settle(page);
  await page.getByRole("link", { name: "Investment", exact: true }).click();
  await expect(page.getByRole("dialog").getByLabel("Quantity")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/type=buy/);
  await expect(page).not.toHaveURL(/new=/);

  // Crypto: a deposit, so the type starts as deposit and not buy.
  await page.goto("/en/crypto");
  await settle(page);
  await page.getByRole("link", { name: "Crypto deposit" }).click();
  await expect(page.getByRole("dialog").getByLabel("Type")).toHaveValue(
    "deposit",
  );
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

// One check per test, each from a fresh page: a second action in the same page
// started while the first one was still tidying its `?new=` parameter with
// another navigation, and the two raced (seen once on a slow CI runner).
async function runAction(page: Page, text: string) {
  await page.goto("/en/dashboard");
  const box = await openPalette(page);
  await box.fill(text);
  await page.keyboard.press("Enter");
}

test("global search: add investment opens the investment form", async ({
  page,
}) => {
  await runAction(page, "add invest");
  await expect(page).toHaveURL(/\/investments\/transactions/);
  await expect(page.getByRole("dialog").getByLabel("Quantity")).toBeVisible();
});

test("global search: add crypto opens the deposit form", async ({ page }) => {
  await runAction(page, "add crypto");
  await expect(page).toHaveURL(/\/crypto/);
  await expect(page.getByRole("dialog").getByLabel("Type")).toHaveValue(
    "deposit",
  );
});
