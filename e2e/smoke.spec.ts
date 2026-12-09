import { expect, test } from "@playwright/test";

test("unauthenticated users are redirected to a bilingual login page", async ({
  page,
}) => {
  await page.goto("/en/dashboard");
  await expect(page).toHaveURL(/\/en\/login$/);
  await expect(page.getByText("Continue with Google")).toBeVisible();
  await page.goto("/es/settings");
  await expect(page).toHaveURL(/\/es\/login$/);
  await expect(page.getByText("Continuar con Google")).toBeVisible();
});
