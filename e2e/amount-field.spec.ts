import { expect, test } from "@playwright/test";
import { loginAsTestUser, openDialog, query, type TestUser } from "./helpers";

let u: TestUser;
test.beforeEach(async ({ context }) => {
  u = await loginAsTestUser(context);
});
test.afterEach(async () => {
  await u.cleanup();
});

test("amount field masks thousands and saves the plain value", async ({
  page,
}) => {
  await page.goto("/es/transactions");
  await openDialog(
    page,
    page.getByRole("button", { name: "Agregar", exact: true }),
  );
  const amount = page.getByLabel(/^Monto/);
  await amount.pressSequentially("1234567,5");
  await expect(amount).toHaveValue("1.234.567,5");

  await page.getByLabel("Descripción").fill("e2e mask");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("e2e mask")).toBeVisible();

  const rows = await query<{ amount: string }>(
    `select amount::text from transaction where user_id=$1`,
    [u.id],
  );
  expect(rows).toEqual([{ amount: "-1234567.50000000" }]);
});

test("amount field keeps the caret and ignores bad input while editing", async ({
  page,
}) => {
  await page.goto("/es/transactions");
  await openDialog(
    page,
    page.getByRole("button", { name: "Agregar", exact: true }),
  );
  const amount = page.getByLabel(/^Monto/);
  const caret = () =>
    amount.evaluate((el: HTMLInputElement) => el.selectionStart);
  const moveCaret = (n: number) =>
    amount.evaluate(
      (el: HTMLInputElement, pos) => el.setSelectionRange(pos, pos),
      n,
    );

  // A digit typed in the middle stays where it was typed.
  await amount.pressSequentially("1234567");
  await moveCaret(1);
  await amount.pressSequentially("9");
  await expect(amount).toHaveValue("19.234.567");
  expect(await caret()).toBe(2);

  // Forward Delete walks across a group mark instead of getting stuck on it.
  await amount.fill("");
  await amount.pressSequentially("1234567");
  await moveCaret(1);
  await amount.press("Delete");
  await expect(amount).toHaveValue("134.567");
  await amount.press("Delete");
  await expect(amount).toHaveValue("14.567");

  // Letters and a second decimal mark are ignored.
  await amount.fill("");
  await amount.pressSequentially("12,34");
  await moveCaret(1);
  await amount.pressSequentially(",a");
  await expect(amount).toHaveValue("12,34");

  // Starting with the decimal mark gives 0,5 and the next digit goes after the comma.
  await amount.fill("");
  await amount.pressSequentially(",5");
  await expect(amount).toHaveValue("0,5");
});

test("amount field reads pasted amounts without changing their value", async ({
  page,
}) => {
  await page.goto("/es/transactions");
  await openDialog(
    page,
    page.getByRole("button", { name: "Agregar", exact: true }),
  );
  const amount = page.getByLabel(/^Monto/);
  const paste = (text: string) =>
    amount.evaluate((el: HTMLInputElement, t) => {
      const data = new DataTransfer();
      data.setData("text", t);
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, text);
  const select = (from: number, to: number) =>
    amount.evaluate(
      (el: HTMLInputElement, [a, b]) => el.setSelectionRange(a, b),
      [from, to],
    );

  // A foreign decimal point is a decimal, not swallowed as a thousand group.
  await amount.focus();
  await paste("1234.56");
  await expect(amount).toHaveValue("1.234,56");

  // A fragment with no integer part is appended as a fraction, not as a digit.
  await amount.fill("");
  await amount.pressSequentially("12");
  await paste(",5");
  await expect(amount).toHaveValue("12,5");

  // Zeros of a pasted fragment survive inside the decimals.
  await amount.fill("");
  await amount.pressSequentially("12,3");
  await paste("05");
  await expect(amount).toHaveValue("12,305");

  // A pasted mark does not move the decimal point that is already there.
  await amount.fill("");
  await amount.pressSequentially("12,34");
  await select(1, 1);
  await paste(",5");
  await expect(amount).toHaveValue("152,34");
});
