import { test, expect } from "@playwright/test";
test("chat, history and pinned source viewer", async ({ page }) => {
  test.setTimeout(90000);
  const repo = {
    _id: "abc",
    fullName: "org/app",
    branch: "main",
    commitSha: "01234567",
    snapshotId: "snap",
    files: [],
    excluded: [],
    vectorIndex: { count: 1, snapshotId: "snap" },
  };
  const turn = {
    ...repo,
    question: "Session?",
    conversationId: "thread",
    requestId: "request",
    answer: "Check verifySession [S1]",
    status: "complete",
    citations: [{ path: "auth.ts", label: "[S1]", startLine: 2, endLine: 3 }],
  };
  let saved = false;
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path.endsWith("/session"))
      return route.fulfill({ json: { database: true, user: null } });
    if (path.endsWith("/repositories")) return route.fulfill({ json: [repo] });
    if (path.endsWith("/chats") && req.method() === "POST") {
      saved = true;
      return route.fulfill({
        contentType: "text/event-stream",
        body:
          'event: start\ndata: {"conversationId":"thread"}\n\nevent: delta\ndata: {"text":"Check"}\n\nevent: done\ndata: ' +
          JSON.stringify(turn) +
          "\n\n",
      });
    }
    if (path.endsWith("/chats"))
      return route.fulfill({
        json: saved ? [{ ...repo, _id: "thread", title: turn.question }] : [],
      });
    if (path.endsWith("/thread")) return route.fulfill({ json: [turn] });
    if (path.includes("/source/"))
      return route.fulfill({
        json: { text: "// auth\nfunction verifySession(){\n return true }" },
      });
    return route.fulfill({ json: repo });
  });
  await page.goto("/");
  await page.getByText("Open chat").click();
  await page.getByLabel("Ask about this repository").fill("Session?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(turn.answer)).toBeVisible();
  await page.reload();
  await page.getByText("Open chat").click();
  await page.getByLabel("Conversation history").selectOption("thread");
  await page.getByText("[S1] auth.ts:2–3").click();
  await expect(page.getByRole("link", { name: /on GitHub/ })).toHaveAttribute(
    "href",
    "https://github.com/org/app/blob/01234567/auth.ts#L2-L3",
  );
  await expect(page.locator(".citation-range")).toHaveCount(2, {
    timeout: 60000,
  });
});
