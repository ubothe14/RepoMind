import { test, expect } from "@playwright/test";
test("full-screen landing, motion preferences and scroll navigation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.getByText("Find branches")).toBeVisible();
  await page.getByLabel("Pause motion").click();
  await page.reload();
  await expect(page.getByLabel("Resume motion")).toBeVisible();
  await page.getByText("Explore the tools").click();
  await expect(page.locator(".features")).toBeInViewport();
  await page.getByLabel("Resume motion").click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".sat0")).toHaveCSS("animation-name", "none");
  for (const width of [360, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(
      await page.locator(".launch").evaluate((e) => e.clientHeight),
    ).toBeGreaterThanOrEqual(775);
  }
});
