import { test, expect, vi } from "vitest";
import { draft, formats } from "../apps/api/src/drafts";
import { Octokit } from "@octokit/rest";
import { createApp } from "../apps/api/src/app";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";

const config = { fullName: "test/repo", commitSha: "abc", githubId: 1 };
const files = [
  { path: "a file.ts", text: "// hello\napp.get('/status',handler)" },
];
const reply = () =>
  Response.json({ message: { content: "## Local draft [1]" } });
test("grounded drafts use exact revision lines and validate file selection", async () => {
  const gh = new Octokit();
  for (const kind of ["readme", "onboarding", "api", "review"] as const) {
    const d = await draft(gh, config, files, kind, files[0].path, async () =>
      reply(),
    );
    expect(d.markdown).toContain(
      "https://github.com/test/repo/blob/abc/a%20file.ts#L" +
        (kind === "api" ? "2" : "1") +
        "-L2",
    );
  }
  await expect(
    draft(gh, config, files, "review", "other.ts"),
  ).rejects.toMatchObject({ status: 422 });
  await expect(draft(gh, config, files, "pr", -1)).rejects.toMatchObject({
    status: 400,
  });
  await expect(
    draft(
      gh,
      config,
      files,
      "readme",
      null,
      async () => new Response("", { status: 500 }),
    ),
  ).rejects.toMatchObject({ status: 503 });
});
test("summarizes commit and PR patches, rejects a moving PR head", async () => {
  let change = false,
    reads = 0;
  const github = new Octokit({
    request: {
      fetch: async (url: string) => {
        if (url.includes("/commits/"))
          return Response.json({ commit: { message: "changed" }, files: [] });
        if (url.endsWith("/files?per_page=100"))
          return Response.json([
            {
              filename: "code.ts",
              patch: "+ function demo(){}",
              status: "added",
              additions: 1,
              deletions: 0,
            },
          ]);
        if (url.includes("/pulls/"))
          return Response.json({
            title: "new",
            head: { sha: change ? String(++reads) : "head" },
            base: { sha: "base" },
            changed_files: 1,
          });
        return Response.json({ id: 1, visibility: "public", private: false });
      },
    },
  });
  const http = vi.fn(async () => reply());
  expect(
    (await draft(github, config, [], "commit", null, http)).markdown,
  ).toContain("/commit/abc");
  const pr = await draft(github, config, [], "pr", 12, http);
  expect(pr.markdown).toContain("/pull/12");
  expect(pr.references).toHaveLength(2);
  change = true;
  await expect(draft(github, config, [], "pr", 12, http)).rejects.toMatchObject(
    { status: 409 },
  );
});
test("draft endpoint checks owner, snapshot and format before inference", async () => {
  const db = await MongoMemoryServer.create();
  try {
    await mongoose.connect(db.getUri());
    const http = vi.fn(async () => reply());
    const client = request(createApp("http://127.0.0.1:5173", {}, http));
    const repo = await mongoose
      .model("Repository")
      .create({
        ...config,
        ownerId: "local",
        snapshotId: "s",
        branch: "main",
        files: [{ path: "index.ts", sha: "1" }],
      });
    await mongoose
      .model("SourceBlob")
      .create({ _id: "local:1:1", text: 'export const name="example"' });
    const post = (kind: string, snapshotId = "s") =>
      client
        .post("/api/v1/repositories/" + repo._id + "/drafts")
        .set({ Host: "127.0.0.1:5173", Origin: "http://127.0.0.1:5173" })
        .send({ kind, snapshotId });
    await post("readme", "old").expect(409);
    await post("__proto__").expect(400);
    await post("readme").expect(200);
    await mongoose
      .model("Repository")
      .updateOne({ _id: repo._id }, { ownerId: "other" });
    await post("readme").expect(404);
    expect(http).toHaveBeenCalledTimes(1);
  } finally {
    await mongoose.disconnect();
    await db.stop();
  }
}, 180000);
