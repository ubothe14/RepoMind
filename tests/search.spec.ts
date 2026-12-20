import { test, expect } from "@playwright/test";
test("builds, searches and removes the selected snapshot index", async ({
  page,
}) => {
  let indexed = false;
  const repo = {
    _id: "abc",
    fullName: "org/app",
    branch: "main",
    commitSha: "01234567",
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
    if (path.endsWith("/index")) {
      expect(req.postDataJSON().snapshotId).toBe("snap");
      indexed = req.method() === "POST";
      return indexed
        ? route.fulfill({ json: { count: 1, reused: 0, snapshotId: "snap" } })
        : route.fulfill({ status: 204 });
    }
    if (path.endsWith("/search")) {
      expect(req.postDataJSON()).toEqual({
        snapshotId: "snap",
        query: "user sessions",
      });
      return route.fulfill({
        json: {
          snapshotId: "snap",
          matches: [
            {
              path: "auth.ts",
              id: "one",
              startLine: 4,
              endLine: 8,
              text: "function session() {}",
            },
          ],
        },
      });
    }
    return route.fulfill({
      json: {
        ...repo,
        vectorIndex: indexed ? { count: 1, snapshotId: "snap" } : undefined,
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Build index" }).click();
  await page.getByLabel("Search code").fill("user sessions");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("link", { name: "auth.ts:4–8" })).toHaveAttribute(
    "href",
    "https://github.com/org/app/blob/01234567/auth.ts#L4-L8",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Remove index" }).click();
  await expect(page.getByRole("button", { name: "Build index" })).toBeVisible();
});
