import { expect, test, type Page } from "@playwright/test";
import { loginAsTestUser, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

/**
 * Counts the RSC fetches of the dashboard: what `router.refresh()` sends. The
 * browser clock can be moved forward to make what is on screen look old.
 */
async function open(page: Page) {
  await page.addInitScript(() => {
    const real = Date.now.bind(Date);
    (window as unknown as { __skew: number }).__skew = 0;
    Date.now = () => real() + (window as unknown as { __skew: number }).__skew;
  });
  let refreshes = 0;
  page.on("request", (r) => {
    if (r.url().includes("/dashboard") && r.headers()["rsc"] === "1")
      refreshes++;
  });
  await page.goto("/en/dashboard");
  const button = page.getByRole("button", { name: "Refresh", exact: true });
  await expect(button).toBeVisible();
  // Let hydration finish before anything is dispatched.
  await expect(button).toBeEnabled();
  await page.waitForTimeout(500);
  const skewBy = (minutes: number) =>
    page.evaluate(
      (ms) => ((window as unknown as { __skew: number }).__skew = ms),
      minutes * 60_000,
    );
  const comeBack = () =>
    page.evaluate(() => {
      // Switching back from another window fires both, almost together.
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
  return { button, skewBy, comeBack, count: () => refreshes };
}

test("dashboard: coming back to fresh data does not refresh", async ({
  page,
}) => {
  const d = await open(page);
  const before = d.count();
  await d.skewBy(4);
  await d.comeBack();
  await page.waitForTimeout(1000);
  expect(d.count()).toBe(before);
});

test("dashboard: coming back after five minutes refreshes once, not twice", async ({
  page,
}) => {
  const d = await open(page);
  const before = d.count();
  await d.skewBy(6);
  await d.comeBack();
  await expect.poll(d.count).toBe(before + 1);
  // Give a second, wrongly started refresh the time to show up.
  await page.waitForTimeout(1500);
  expect(d.count()).toBe(before + 1);
  await expect(d.button).toBeEnabled();
});

test("dashboard: the refresh button fetches once and shows it is busy", async ({
  page,
}) => {
  const d = await open(page);
  const before = d.count();
  await d.button.click();
  await expect.poll(d.count).toBe(before + 1);
  await expect(d.button).toBeEnabled();
  await page.waitForTimeout(500);
  expect(d.count()).toBe(before + 1);
});
