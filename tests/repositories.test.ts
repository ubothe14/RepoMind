import { test, expect, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../apps/api/src/app";
import { filterTree } from "../apps/api/src/repositories";
const entry = (path: string, text = "ok") => ({
  path,
  mode: "100644",
  type: "blob",
  size: text.length,
  sha: createHash("sha1")
    .update("blob " + text.length + "\0" + text)
    .digest("hex"),
});
test("rejects partial or oversized trees, excludes sensitive files and links", () => {
  expect(() => filterTree([], true)).toThrow(/incomplete/);
  expect(() =>
    filterTree(Array(2001).fill(entry("index.ts")), false),
  ).toThrow();
  expect(() =>
    filterTree(Array(81).fill({ ...entry("a.ts"), size: 262144 }), false),
  ).toThrow(/20 MiB/);
  expect(
    filterTree(
      [
        entry("a.ts"),
        entry(".env.json"),
        entry("vendor/a.ts"),
        { ...entry("b.js"), mode: "120000" },
        { ...entry("c.ts"), size: 262145 },
      ],
      false,
    ).excluded,
  ).toHaveLength(4);
});
test("validates URL, resolves branches, publishes changes atomically and reuses local source", async () => {
  const db = await MongoMemoryServer.create();
  try {
    await mongoose.connect(db.getUri());
    let revision = 1,
      fail = false,
      limited = false,
      downloads = 0;
    const http = vi.fn(async (input: Parameters<typeof fetch>[0]) => {
      const url = new URL(String(input));
      if (limited) return Response.json({ message: "limit" }, { status: 429 });
      if (url.hostname === "raw.githubusercontent.com") {
        downloads++;
        return new Response(url.pathname.endsWith("new.ts") ? "new" : "ok", {
          status: fail ? 500 : 200,
        });
      }
      if (url.pathname.endsWith("/branches"))
        return Response.json([{ name: "dev" }, { name: "main" }]);
      if (url.pathname.endsWith("/branches/dev"))
        return Response.json({
          name: "dev",
          commit: {
            sha: String(revision).repeat(40),
            commit: { tree: { sha: "a".repeat(40) } },
          },
        });
      if (url.pathname.includes("/git/trees/"))
        return Response.json({
          truncated: false,
          tree: [
            entry("keep.js"),
            revision === 1 ? entry("old.ts") : entry("new.ts", "new"),
          ],
        });
      return Response.json({
        full_name: "org/app",
        id: 1,
        default_branch: "main",
        visibility: "public",
        private: false,
      });
    });
    const client = request(createApp("http://127.0.0.1:5173", {}, http));
    const headers = { Host: "127.0.0.1:5173", Origin: "http://127.0.0.1:5173" };
    const post = (path: string, body = {}) =>
      client
        .post("/api/v1/" + path)
        .set(headers)
        .send(body);
    const get = (path: string) => client.get("/api/v1/" + path).set(headers);
    const url = "https://github.com/org/app.git";
    await post("github/resolve", {
      url: "https://github.com.evil/org/app",
    }).expect(400);
    expect(http).not.toHaveBeenCalled();
    limited = true;
    await post("github/resolve", { url }).expect(429);
    limited = false;
    expect(
      (await post("github/resolve", { url }).expect(200)).body.branches,
    ).toEqual(["main", "dev"]);
    const result = await post("repositories", { url, branch: "dev" }).expect(
      201,
    );
    const path = "repositories/" + result.body.id;
    const first = (await get(path)).body;
    await post(path + "/sync").expect(200, {
      id: result.body.id,
      unchanged: true,
    });
    revision = 2;
    fail = true;
    await post(path + "/sync").expect(502);
    expect((await get(path)).body.snapshotId).toBe(first.snapshotId);
    const old =
      path + "/files/" + first.files[0]._id + "?snapshotId=" + first.snapshotId;
    await get(old).expect(200);
    fail = false;
    await post(path + "/sync").expect(200);
    expect(downloads).toBe(3);
    expect(
      (await get(path)).body.files.map((f: { path: string }) => f.path),
    ).toEqual(["keep.js", "new.ts"]);
    await get(old).expect(409);
    await get(path + "/analysis?snapshotId=" + first.snapshotId).expect(409);
  } finally {
    await mongoose.disconnect();
    await db.stop();
  }
}, 180000);
