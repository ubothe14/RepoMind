import { test, expect } from "@playwright/test";
test("inspects dependency graph, exports Mermaid and follows inferred request calls", async ({
  page,
}) => {
  test.setTimeout(90000);
  const repo = {
    _id: "abc",
    fullName: "org/app",
    branch: "main",
    commitSha: "abc123",
    snapshotId: "s1",
    files: [],
    excluded: [],
  };
  const site = { path: "api.ts", startLine: 1, endLine: 1 };
  const data = {
    technologies: [],
    symbols: [],
    languages: { TypeScript: 2 },
    ...repo,
    statuses: [{ path: "api.ts" }, { path: "user.ts" }],
    edges: [
      { ...site, kind: "internal", name: "./user", target: "user.ts" },
      { ...site, kind: "external", name: "express", target: null },
    ],
    routes: [
      {
        ...site,
        method: "GET",
        pattern: "/profile",
        steps: [
          {
            path: "user.ts",
            startLine: 2,
            endLine: 5,
            kind: "handler",
            name: "readUser",
            parent: -1,
          },
        ],
      },
    ],
  };
  await page.route("**/api/v1/**", async (r) => {
    const path = new URL(r.request().url()).pathname;
    return r.fulfill({
      json: path.endsWith("/session")
        ? { database: true, user: null }
        : path.endsWith("/repositories")
          ? [repo]
          : path.endsWith("/analysis")
            ? data
            : repo,
    });
  });
  page.on("pageerror", (error) => console.error(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Architecture", exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(2, {
    timeout: 30000,
  });
  await page.getByLabel("External and unresolved").check();
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await page
    .locator(".react-flow__node")
    .filter({ hasText: "user.ts" })
    .click();
  await expect(page.getByLabel("Inspect node")).toHaveValue("n1");
  await page.getByRole("button", { name: "Focus file" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  await page.getByText("Mermaid preview").click();
  await expect
    .poll(
      () =>
        page
          .getByAltText("Mermaid architecture diagram")
          .evaluate((img: HTMLImageElement) => img.naturalWidth),
      { timeout: 25000 },
    )
    .toBeGreaterThan(0);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export .mmd" }).click();
  expect((await download).suggestedFilename()).toBe("dependencies.mmd");
  await page.getByText("Interactive view").click();
  await page.getByText("Request flows (1)").click();
  await expect(page.getByText(/Inferred from source/)).toBeVisible();
  await expect(page.getByRole("link", { name: "user.ts:2–5" })).toHaveAttribute(
    "href",
    "https://github.com/org/app/blob/abc123/user.ts#L2-L5",
  );
  await expect(
    page.locator(".react-flow__node").filter({ hasText: "readUser" }),
  ).toBeVisible();
});
