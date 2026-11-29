import { expect, test } from "@playwright/test";

test.describe("Home page", () => {
  test("displays the application title", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "IT Helpdesk",
      }),
    ).toBeVisible();
  });

  test("displays the application description", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByText(
        "Plateforme de gestion des demandes de support informatique.",
      ),
    ).toBeVisible();
  });
});
