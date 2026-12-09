import { expect, test } from "@playwright/test";
import { loginAsTestUser, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

test("add an expense", async ({ page }) => {
  await page.goto("/en/transactions");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel(/^Amount/).fill("1234.50");
  await page.getByLabel("Description").fill("e2e lunch");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("e2e lunch")).toBeVisible();

  const rows = await query<{ amount: string; currency: string }>(
    `select amount::text, currency from transaction where user_id=$1`,
    [u.id],
  );
  expect(rows).toEqual([{ amount: "-1234.50000000", currency: "ARS" }]);
});

test("pay a bill creates the expense and marks it paid", async ({ page }) => {
  await page.goto("/en/bills");
  await expect(page.getByText("E2E Electricity").first()).toBeVisible();
  await page.getByRole("button", { name: "Pay", exact: true }).first().click();
  await page.getByRole("button", { name: "Confirm payment" }).click();
  await expect(page.getByText("Marked as paid")).toBeVisible();

  // Only the first occurrence (the seeded one) was paid.
  const [occ] = await query<{ status: string; transaction_id: string | null }>(
    `select status, transaction_id from bill_occurrence where id=$1`,
    [u.occurrenceId],
  );
  expect(occ.status).toBe("paid");
  expect(occ.transaction_id).not.toBeNull();
  const [tx] = await query<{ amount: string }>(
    `select amount::text from transaction where user_id=$1`,
    [u.id],
  );
  expect(tx.amount).toBe("-15000.00000000");
});

test("export is scoped to the signed-in user", async ({ page }) => {
  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.tables.accounts.map((a: { name: string }) => a.name)).toEqual([
    "E2E Bank",
  ]);
  expect(JSON.stringify(body)).not.toContain("session_token");
  expect((await page.request.get("/api/export?table=nope")).status()).toBe(400);
});

test("export requires a session", async ({ browser }) => {
  const ctx = await browser.newContext();
  const res = await ctx.request.get("http://localhost:3000/api/export", {
    maxRedirects: 0,
  });
  expect(res.status()).not.toBe(200);
  await ctx.close();
});
