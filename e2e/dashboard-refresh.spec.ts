import { expect, test, type Page, type Request } from "@playwright/test";
import { loginAsTestUser, type TestUser } from "./helpers";

/**
 * A refresh is an RSC request for the dashboard. `next start` also prefetches
 * links (and re-prefetches them after a refresh) with the same header plus
 * `next-router-prefetch` (values 1 and 3); `next dev` does not. A real refresh
 * never carries that header, so anything that does is not counted.
 */
const isRefresh = (r: Request) => {
  const h = r.headers();
  return (
    r.url().includes("/dashboard") &&
    h["rsc"] === "1" &&
    h["next-router-prefetch"] === undefined
  );
};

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
async function open(page: Page, clockOffsetMinutes = 0) {
  await page.addInitScript((offset) => {
    const real = Date.now.bind(Date);
    (window as unknown as { __skew: number }).__skew = offset * 60_000;
    Date.now = () => real() + (window as unknown as { __skew: number }).__skew;
  }, clockOffsetMinutes);
  let refreshes = 0;
  page.on("request", (r) => {
    if (isRefresh(r)) refreshes++;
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
  // Hold the refresh back, so the busy state is there to be seen.
  await page.route(
    (url) => url.pathname.endsWith("/dashboard"),
    async (route) => {
      if (route.request().headers()["rsc"] === "1")
        await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    },
  );
  const before = d.count();
  await d.button.click();
  // While the data is on its way: disabled, marked busy, icon turning.
  await expect(d.button).toBeDisabled();
  await expect(d.button).toHaveAttribute("aria-busy", "true");
  await expect(d.button.locator("svg")).toHaveClass(/animate-spin/);
  // And back to normal once it has arrived.
  await expect(d.button).toBeEnabled();
  await expect(d.button).not.toHaveAttribute("aria-busy", "true");
  await expect(d.button.locator("svg")).not.toHaveClass(/animate-spin/);
  await page.waitForTimeout(500);
  expect(d.count()).toBe(before + 1);
});

test("dashboard: the label moves on by itself, with no event and no request", async ({
  page,
}) => {
  // A fake clock, so the 30-second timer can be reached without waiting.
  await page.clock.install();
  let refreshes = 0;
  page.on("request", (r) => {
    if (isRefresh(r)) refreshes++;
  });
  await page.goto("/en/dashboard");
  const label = page.getByText(/^Updated /);
  await expect(label).toHaveText("Updated just now");
  // The exact time stays in the tooltip.
  await expect(label).toHaveAttribute("title", /^\d{2}:\d{2} (AM|PM)$/);
  await page.waitForTimeout(500);
  const before = refreshes;
  // Three minutes on, under the five that trigger a refresh. Only the
  // interval can move the text: no focus or visibility event is sent.
  await page.clock.fastForward("03:00");
  await expect(label).toHaveText("Updated 3 minutes ago");
  await page.waitForTimeout(500);
  expect(refreshes).toBe(before);
});

test("dashboard: a browser clock an hour ahead does not refresh fresh data", async ({
  page,
}) => {
  // Age is counted on this browser's clock from when the data arrived, not
  // against the server's render time.
  const d = await open(page, 60);
  const before = d.count();
  await d.comeBack();
  await page.waitForTimeout(1000);
  expect(d.count()).toBe(before);
});

test("dashboard: a browser clock an hour behind still refreshes after five minutes", async ({
  page,
}) => {
  const d = await open(page, -60);
  const before = d.count();
  await d.skewBy(-60 + 6);
  await d.comeBack();
  await expect.poll(d.count).toBe(before + 1);
});

test("dashboard: a keyboard refresh keeps focus and restarts the age", async ({
  page,
}) => {
  const d = await open(page);
  await d.skewBy(3);
  await d.comeBack();
  const label = page.getByText(/^Updated /);
  await expect(label).toHaveText("Updated 3 minutes ago");
  await d.button.focus();
  const before = d.count();
  await page.keyboard.press("Enter");
  await expect.poll(d.count).toBe(before + 1);
  await expect(d.button).toBeEnabled();
  // The same button, still focused, and the data counted as new.
  await expect(d.button).toBeFocused();
  await expect(label).toHaveText("Updated just now");
});

test("dashboard: a refresh does not take focus back from where the user moved it", async ({
  page,
}) => {
  const d = await open(page);
  await page.route(
    (url) => url.pathname.includes("/dashboard"),
    async (route) => {
      if (route.request().headers()["rsc"] === "1")
        await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    },
  );
  await d.button.focus();
  await page.keyboard.press("Enter");
  await expect(d.button).toBeDisabled();
  // Moves on to another control while the data is on its way.
  const other = page.getByRole("link", { name: "USD", exact: true });
  await other.focus();
  await expect(d.button).toBeEnabled();
  await expect(other).toBeFocused();
});
