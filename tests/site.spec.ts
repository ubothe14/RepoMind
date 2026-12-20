import { test, expect } from "@playwright/test";
test("navigate mobile site and prepare a public contact draft without sending it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto("/");
  await page.getByLabel("Navigation menu").click();
  await page.locator("header").getByText("Contact us").click();
  await page.getByLabel("Subject").fill("Example");
  await page.getByLabel("Message").fill("Sample question");
  await expect(page.getByText("Continue to GitHub")).toBeEnabled();
  await page.locator("footer").getByText("Privacy").click();
  await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
  await page.locator("footer").getByText("Documentation").click();
  await expect(page.getByText("Write and review")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
test("generate, edit and download repository Markdown", async ({ page }) => {
  const repo = {
    _id: "abc",
    fullName: "org/app",
    branch: "main",
    commitSha: "abc123",
    snapshotId: "snap",
    files: [],
    excluded: [],
  };
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path.endsWith("/session"))
      return route.fulfill({ json: { database: true, user: null } });
    if (path.endsWith("/repositories")) return route.fulfill({ json: [repo] });
    if (path.endsWith("/drafts")) {
      expect(req.postDataJSON()).toMatchObject({
        kind: "pr",
        value: 15,
        snapshotId: "snap",
      });
      return route.fulfill({
        json: {
          markdown: "# Summary",
          references: [],
          revision: "1234",
          partial: true,
        },
      });
    }
    return route.fulfill({ json: repo });
  });
  await page.goto("/#workspace");
  await page.getByText("Open studio").click();
  await page.getByRole("button", { name: "Pull request" }).click();
  await page.getByLabel("Pull request number").fill("15");
  await page.getByText("Generate draft").click();
  await expect(page.getByLabel("Markdown draft")).toHaveValue("# Summary");
  await page.getByLabel("Markdown draft").fill("# Edited");
  const action = page.waitForEvent("download");
  await page.getByText("Download Markdown").click();
  expect((await action).suggestedFilename()).toBe("pr-1234.md");
  await page.getByText("Contact us").first().click();
  await page.locator("header").getByText("Workspace").click();
  await expect(page.getByLabel("Markdown draft")).toHaveValue("# Edited");
});
