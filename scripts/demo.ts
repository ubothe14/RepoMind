import { chromium } from "playwright";
import { createApp } from "../apps/api/src/app";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { mkdir } from "node:fs/promises";
import { once } from "node:events";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:4186";
const db = await MongoMemoryServer.create();
const server = createApp(origin, {}).listen(4186, "127.0.0.1");
try {
  await once(server, "listening");
  await mongoose.connect(db.getUri());
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chromium",
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(120000);
    await mkdir("docs/images", { recursive: true });
    await page.goto(origin);
    await page
      .getByLabel("GitHub repository URL")
      .fill("https://github.com/ubothe14/RepoMind");
    await page.screenshot({ path: "docs/images/home.png" });
    await page.getByText("Find branches").click();
    await page.getByText("Import branch").click();
    await page.getByRole("button",{name:"Open studio",exact:true}).waitFor();
    await page.reload();
    await page.getByRole("button",{name:"Open studio",exact:true}).click();
    await page.screenshot({ path: "docs/images/workspace.png" });
    await page.getByRole("button",{name:"Close studio",exact:true}).click();
    await page
      .getByRole("button", { name: "Architecture", exact: true })
      .click();
    await page.locator(".react-flow__node").first().waitFor();
    await page
      .getByLabel("Focus file")
      .selectOption("apps/api/src/repositories.ts");
    await page.locator(".react-flow__node").first().waitFor();
    await page
      .getByText("Dependency graph", { exact: true })
      .evaluate((el) => el.closest("div")!.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(800);
    await page.screenshot({ path: "docs/images/graph.png" });
    const repo = (await mongoose
      .model("Repository")
      .findOne()
      .lean()) as unknown as {
      fullName: string;
      commitSha: string;
      files: unknown[];
    };
    assert.equal(repo.fullName, "ubothe14/RepoMind");
    console.log(repo.fullName, repo.commitSha, repo.files.length);
  } finally {
    await browser.close();
  }
} finally {
  server.close();
  await mongoose.disconnect();
  await db.stop();
}
