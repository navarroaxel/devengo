import { expect, test } from "@playwright/test";
import { loginAsTestUser, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

// The section's name on its main page, then the name and the tab's: the title
// says which page you are on, as the tab does.
const PAGES: Record<string, [string, string][]> = {
  en: [
    ["/investments", "Investments"],
    ["/investments/exposure", "Investments Exposure"],
    ["/investments/performance", "Investments Performance"],
    ["/investments/distribution", "Investments Distribution"],
    ["/investments/cashflow", "Investments Cash Flow"],
    ["/investments/transactions", "Investments Transactions"],
    ["/investments/import", "Investments Import"],
    ["/crypto", "Crypto"],
    ["/crypto/transactions", "Crypto Transactions"],
    ["/crypto/earn", "Crypto Earn"],
  ],
  es: [
    ["/investments", "Inversiones"],
    ["/investments/exposure", "Inversiones Exposición"],
    ["/investments/performance", "Inversiones Rendimiento"],
    ["/investments/distribution", "Inversiones Distribución"],
    ["/investments/cashflow", "Inversiones Flujo de cobros"],
    ["/investments/transactions", "Inversiones Operaciones"],
    ["/investments/import", "Inversiones Importar"],
    ["/crypto", "Crypto"],
    ["/crypto/transactions", "Crypto Operaciones"],
    ["/crypto/earn", "Crypto Earn"],
  ],
};

for (const [locale, pages] of Object.entries(PAGES))
  test(`page titles follow the tab (${locale})`, async ({ page }) => {
    // Ten pages, some compiled cold: the default 30 s is tight under load.
    test.setTimeout(90_000);
    for (const [path, title] of pages) {
      await page.goto(`/${locale}${path}`);
      await expect(page.getByRole("heading", { level: 1 }), path).toHaveText(
        title,
      );
      // The active tab is the same words the title ends with.
      const active = page.locator("main nav [aria-current=page]");
      if (title.includes(" "))
        await expect(active, path).toHaveText(
          new RegExp(`^${title.split(" ").slice(1).join(" ")}$`),
        );
    }
  });
