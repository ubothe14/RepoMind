import { expect, test } from "vitest";
import { createApp } from "../apps/api/src/app";
import { verifiedChunks, clearChunkCache } from "../apps/api/src/rag";
import request from "supertest";

test("private mode fails closed, rejects cross-origin access and limits expensive actions", async () => {
  const origin = "http://127.0.0.1:4173";
  const headers = { Host: "127.0.0.1:4173", Origin: origin };
  expect(() => createApp(origin, { REPOMIND_REQUIRE_AUTH: "true" })).toThrow();
  const protectedApp = request(
    createApp(origin, {
      GITHUB_CLIENT_ID: "test",
      GITHUB_CLIENT_SECRET: "test",
      JWT_SECRET: "a".repeat(32),
    }),
  );
  await protectedApp.get("/api/v1/repositories").set(headers).expect(401);
  await protectedApp
    .get("/api/v1/session")
    .set(headers)
    .expect("Cache-Control", "no-store")
    .expect("Content-Security-Policy", /frame-ancestors 'none'/);
  const app = request(createApp(origin, {}));
  await app
    .post("/api/v1/example")
    .set(headers)
    .set("Origin", "https://example.com")
    .expect(403);
  for (let i = 0; i < 30; i++)
    await app.post("/api/v1/example").set(headers).expect(404);
  await app
    .post("/api/v1/example")
    .set(headers)
    .expect(429)
    .expect("Retry-After", /\d+/);
});
test("cached chunks respect collection and source changes", async () => {
  const ref = { name: "repo1", version: "test", count: 1, snapshotId: "one" };
  const files = Array.from({ length: 60 }, (_, i) => ({
    path: "src/" + i + ".ts",
    text: "export function example(){return " + i + "}",
  }));
  const start = performance.now();
  const a = await verifiedChunks(files, ref);
  const cold = performance.now();
  expect(await verifiedChunks(files, ref)).toBe(a);
  console.log("60-file chunk lookup in ms", {
    cold: cold - start,
    warm: performance.now() - cold,
  });
  expect(await verifiedChunks(files, { ...ref, name: "repo2" })).not.toBe(a);
  const b = await verifiedChunks(files, ref);
  expect(await verifiedChunks(files.slice(1), ref)).not.toBe(b);
  clearChunkCache();
});
test("removes saved branches, chats and blobs for the selected owner only", async () => {
  const { MongoMemoryServer } = await import("mongodb-memory-server-core");
  const { default: mongoose } = await import("mongoose");
  const db = await MongoMemoryServer.create();
  try {
    await mongoose.connect(db.getUri());
    const api = request(createApp("http://127.0.0.1:5173", {}));
    const entry = {
      ownerId: "local",
      githubId: 7,
      fullName: "demo/app",
      branch: "main",
      snapshotId: "one",
    };
    const repo = await mongoose.model("Repository").create(entry);
    await mongoose.model("Repository").create([
      { ...entry, branch: "dev" },
      { ...entry, ownerId: "other" },
    ]);
    await mongoose.model("SourceBlob").create([
      { _id: "local:7:abc", text: "sample" },
      { _id: "other:7:abc", text: "retained" },
    ]);
    await mongoose
      .model("ChatTurn")
      .create({
        ownerId: "local",
        repoId: String(repo._id),
        question: "sample",
      });
    const remove = (confirm: string) =>
      api
        .delete("/api/v1/repositories/" + repo._id)
        .set({ Host: "127.0.0.1:5173", Origin: "http://127.0.0.1:5173" })
        .send({ confirm, snapshotId: "one" });
    await remove("wrong").expect(409);
    await remove("demo/app").expect(204);
    expect(await mongoose.model("SourceBlob").countDocuments()).toBe(1);
    expect(
      await mongoose.model("Repository").countDocuments({ ownerId: "other" }),
    ).toBe(1);
    expect(
      await mongoose.model("Repository").countDocuments({ ownerId: "local" }),
    ).toBe(0);
    expect(await mongoose.model("ChatTurn").countDocuments()).toBe(0);
  } finally {
    await mongoose.disconnect();
    await db.stop();
  }
}, 180000);
