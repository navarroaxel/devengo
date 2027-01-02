import { expect, test } from "@playwright/test";
import { loginAsTestUser, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

// The header lives in the section's layout: changing tab must keep the same
// DOM node (no reload, no flash of the skeleton over it) while the title and
// the active tab follow the URL.
for (const [section, start, tabs] of [
  [
    "investments",
    "/en/investments",
    [
      ["Exposure", "Investments Exposure"],
      ["Cash Flow", "Investments Cash Flow"],
      ["Transactions", "Investments Transactions"],
      ["Holdings", "Investments"],
    ],
  ],
  [
    "crypto",
    "/en/crypto",
    [
      ["Earn", "Crypto Earn"],
      ["Transactions", "Crypto Transactions"],
      ["Holdings", "Crypto"],
    ],
  ],
] as const)
  test(`${section}: changing tab keeps the header mounted`, async ({
    page,
  }) => {
    await page.goto(start);
    const nav = page.locator("main nav").first();
    await expect(nav).toBeVisible();
    await page.evaluate(() => {
      (document.querySelector("main nav") as HTMLElement).dataset.keep = "1";
      (document.querySelector("main h1") as HTMLElement).dataset.keep = "1";
    });
    for (const [tab, title] of tabs) {
      await nav.getByRole("link", { name: tab, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect(nav.locator("[aria-current=page]")).toHaveText(tab);
      // Same nodes as before the click: nothing was torn down and rebuilt.
      await expect(page.locator("main nav[data-keep='1']")).toHaveCount(1);
      await expect(page.locator("main h1[data-keep='1']")).toHaveCount(1);
    }
  });

test("a page that is not a tab has no section header", async ({ page }) => {
  // Unknown instrument: the asset page answers, and the section adds no tabs.
  await page.goto(
    "/en/investments/asset?id=00000000-0000-0000-0000-000000000000",
  );
  await expect(page.locator("main nav [aria-current=page]")).toHaveCount(0);
});
