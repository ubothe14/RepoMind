import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { createApp } from "../apps/api/src/app";
import assert from "node:assert/strict";
const db = await MongoMemoryServer.create();
try {
  await mongoose.connect(db.getUri());
  const origin = "http://127.0.0.1:5173";
  const client = request(createApp(origin, {}));
  const headers = { Host: "127.0.0.1:5173", Origin: origin };
  const files = [
    { path: "auth.ts", sha: "one" },
    { path: "styles.js", sha: "two" },
  ];
  const repo = await mongoose
    .model("Repository")
    .create({
      ownerId: "local",
      githubId: 1,
      branch: "main",
      snapshotId: "abc",
      commitSha: "123",
      files,
    });
  await mongoose.model("SourceBlob").create([
    {
      _id: "local:1:one",
      text: "export function verifySession(token:string){\n // Validate signed sessions and authentication tokens\n return verify(token)\n}",
    },
    { _id: "local:1:two", text: 'function paint(){return "purple"}' },
  ]);
  const path = "/api/v1/repositories/" + repo._id;
  const post = (action: string, snapshotId = "abc") =>
    client
      .post(path + "/" + action)
      .set(headers)
      .send({ snapshotId, query: "How do we verify user sessions?" });
  try {
    await post("search").expect(409);
    await post("index", "stale").expect(409);
    const first = await post("index");
    console.log(first.status, first.body);
    assert.equal(first.status, 200);
    const result = await post("search").expect(200);
    assert.equal(result.body.matches[0].path, "auth.ts");
    assert.equal((await post("index").expect(200)).body.reused, 2);
    console.log("Live API retrieval and reuse passed");
  } finally {
    await client
      .delete(path + "/index")
      .set(headers)
      .send({ snapshotId: "abc" })
      .expect(204);
  }
  await post("search").expect(409);
} finally {
  await mongoose.disconnect();
  await db.stop();
}
