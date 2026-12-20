import { test, expect } from "@playwright/test";
test("select branch, browse a folder and sync", async ({ page }) => {
  let imported = false;
  const repo = {
    _id: "abc",
    fullName: "org/lib",
    branch: "dev",
    commitSha: "0123456789",
    snapshotId: "snap",
    files: [
      { path: "src/main.ts", _id: "one" },
      { path: "src/util.ts", _id: "two" },
    ],
    excluded: [],
  };
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path.endsWith("/analysis")) {
      expect(new URL(req.url()).searchParams.get("snapshotId")).toBe("snap");
      const evidence = {
        name: "React",
        kind: "import",
        path: "src/main.ts",
        startLine: 2,
        endLine: 2,
      };
      return route.fulfill({
        json: {
          ...repo,
          languages: { TypeScript: 2 },
          statuses: repo.files.map((f) => ({ path: f.path, status: "parsed" })),
          symbols: [],
          edges: [
            {
              ...evidence,
              name: "./util",
              kind: "internal",
              target: "src/util.ts",
            },
          ],
          technologies: [evidence],
        },
      });
    }
    if (path.endsWith("/session"))
      return route.fulfill({
        json: { database: true, configured: false, user: null },
      });
    if (path.endsWith("/resolve"))
      return route.fulfill({
        json: {
          fullName: "org/lib",
          defaultBranch: "main",
          branches: ["main", "dev"],
        },
      });
    if (path.endsWith("/sync"))
      return route.fulfill({ json: { id: "abc", unchanged: true } });
    if (req.method() === "POST") {
      expect(req.postDataJSON().branch).toBe("dev");
      imported = true;
      return route.fulfill({ json: { id: "abc" } });
    }
    if (path.endsWith("/repositories"))
      return route.fulfill({ json: imported ? [repo] : [] });
    if (path.includes("/files/"))
      return route.fulfill({
        json: { path: "src/util.ts", text: "export const value = 7" },
      });
    return route.fulfill({ json: repo });
  });
  await page.goto("/");
  await page
    .getByLabel("GitHub repository URL")
    .fill("https://github.com/org/lib");
  await page.getByText("Find branches").click();
  await page.getByLabel("Branch", { exact: true }).selectOption("dev");
  await page.getByText("Import branch").click();
  await page.getByRole("button", { name: "Analyze repository" }).click();
  await expect(
    page.getByRole("link", { name: "src/main.ts:2" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/org/lib/blob/0123456789/src/main.ts#L2-L2",
  );
  await page.getByRole("button", { name: "Dependencies (1)" }).click();
  await expect(page.getByText(/util → src/)).toBeVisible();
  await page.getByLabel("Filter analysis").fill("missing");
  await expect(page.getByText("No matching results.")).toBeVisible();
  await page.getByText("src/", { exact: true }).click();
  await page.getByRole("button", { name: "util.ts" }).click();
  await expect(page.locator("pre")).toContainText("value = 7");
  await page.getByRole("button", { name: "Sync", exact: true }).click();
  await expect(page.getByText("Already up to date.")).toBeVisible();
});
