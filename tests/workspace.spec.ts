import { test, expect } from "@playwright/test";
for (const width of [390, 1440]) {
  test("workspace at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/");
    await expect(
      page.locator("summary").filter({ hasText: "Local API" }),
    ).toContainText("Connected", { timeout: 20000 });
    await page.locator("summary").filter({ hasText: "MongoDB" }).click();
    await expect(page.getByText(/Start MongoDB/)).toBeVisible();
    await page.getByRole("button", { name: "Refresh" }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}
