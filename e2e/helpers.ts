import { createHmac, randomUUID } from "node:crypto";
import { config } from "dotenv";
import { Client } from "pg";
import {
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

config({ path: ".env.local", quiet: true });

// The suite creates and deletes users directly in the database it is pointed
// at, so it must never run against a remote one (production is on Neon).
function testDatabaseUrl() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/@(localhost|127\.0\.0\.1|host\.docker\.internal)[:/]/.test(url)) {
    throw new Error(
      "e2e refuses to run: DATABASE_URL is not a local database.",
    );
  }
  return url;
}

export interface TestUser {
  id: string;
  accountId: string;
  billId: string;
  occurrenceId: string;
  cleanup: () => Promise<void>;
}

/**
 * Mocks login: inserts a user + session straight into the DB and sets the
 * signed Better Auth cookie, so tests skip Google. Everything is deleted
 * afterwards (the user's data cascades).
 */
export async function loginAsTestUser(
  context: BrowserContext,
): Promise<TestUser> {
  const db = new Client({ connectionString: testDatabaseUrl() });
  await db.connect();
  const id = `e2e-${randomUUID()}`;
  const token = randomUUID().replace(/-/g, "");
  const accountId = randomUUID();
  const billId = randomUUID();
  const occurrenceId = randomUUID();
  const catId = randomUUID();
  const due = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

  await db.query(
    `insert into "user"(id,name,email,email_verified) values($1,'E2E',$2,true)`,
    [id, `${id}@example.invalid`],
  );
  await db.query(
    `insert into session(id,user_id,token,expires_at) values($1,$2,$3,now()+interval '1 day')`,
    [randomUUID(), id, token],
  );
  await db.query(
    `insert into finance_account(id,user_id,name,type,currency) values($1,$2,'E2E Bank','bank','ARS')`,
    [accountId, id],
  );
  await db.query(
    `insert into category(id,user_id,name_en,name_es,kind) values($1,$2,'E2E Food','E2E Comida','expense')`,
    [catId, id],
  );
  await db.query(
    `insert into bill(id,user_id,name,account_id,currency,expected_amount,recurrence,start_date) values($1,$2,'E2E Electricity',$3,'ARS',15000,'monthly',$4)`,
    [billId, id, accountId, due],
  );
  await db.query(
    `insert into bill_occurrence(id,user_id,bill_id,due_date) values($1,$2,$3,$4)`,
    [occurrenceId, id, billId, due],
  );

  // Better Auth signs the cookie value as `${token}.${base64(hmac-sha256(token))}`.
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update(token)
    .digest("base64");
  await context.addCookies([
    {
      name: "better-auth.session_token",
      value: encodeURIComponent(`${token}.${sig}`),
      url: "http://localhost:3000",
    },
  ]);

  return {
    id,
    accountId,
    billId,
    occurrenceId,
    cleanup: async () => {
      await db.query(`delete from "user" where id=$1`, [id]);
      await db.end();
    },
  };
}

export async function query<T>(sql: string, params: unknown[]): Promise<T[]> {
  const db = new Client({ connectionString: testDatabaseUrl() });
  await db.connect();
  try {
    return (await db.query(sql, params)).rows as T[];
  } finally {
    await db.end();
  }
}

/**
 * Clicks `trigger` until a dialog is on screen. The pages are server-rendered:
 * a click that lands before React hydrates does nothing, and waiting for the
 * dialog after it would just time out. Never clicks while a dialog is open,
 * so a slow one cannot be opened twice.
 */
export async function openDialog(page: Page, trigger: Locator) {
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    if (!(await dialog.isVisible())) await trigger.click();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  return dialog;
}
