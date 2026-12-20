import { test, expect, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { chatRouter, validateAnswer } from "../apps/api/src/chat";
const chunk = {
  id: "source",
  path: "auth.ts",
  startLine: 1,
  endLine: 2,
  text: "verify()\nreturn true",
};
const files = [{ path: "auth.ts", sha: "original" }];
test("rejects unsupported citations and absent evidence", () => {
  for (const text of ["no links", "[S1]", "No [S1] [S2]", "NO_EVIDENCE"])
    expect(validateAnswer(text, [chunk], files).status).toBe(
      "insufficient_evidence",
    );
  expect(validateAnswer("Check [S1]", [chunk], []).citations).toEqual([]);
});
test("streams, replays, scopes history, handles failure and pins old source", async () => {
  const db = await MongoMemoryServer.create();
  try {
    await mongoose.connect(db.getUri());
    const app = express();
    const repo = {
      _id: "repo",
      ownerId: "one",
      githubId: 123,
      snapshotId: "old",
      commitSha: "aaa",
      files,
      vectorIndex: {
        snapshotId: "old",
        count: 1,
        version: "test",
        name: "test",
      },
    };
    const ask = vi.fn(async function* (question: string) {
      yield "Check ";
      if (question === "fail") throw Error();
      yield "[S1]";
    });
    app.use(express.json());
    app.use(
      "/:repoId/chats",
      chatRouter(
        async (id, res) => ({
          ...repo,
          _id: id,
          ownerId: res.req.get("owner") || "one",
        }),
        async () => [],
        async (key) => (key === "one:123:original" ? chunk.text : undefined),
        ask,
        async () => [chunk],
      ),
    );
    const client = request(app);
    const base = "/repo/chats";
    const body = {
      requestId: randomUUID(),
      snapshotId: "old",
      question: "where?",
    };
    const response = await client.post(base).send(body).expect(200);
    expect(response.text.match(/event: delta/g)).toHaveLength(2);
    expect(response.text).toContain("event: done");
    await client.post(base).send(body).expect(200);
    expect(ask).toHaveBeenCalledTimes(1);
    const conversationId = body.requestId;
    const failure = await client
      .post(base)
      .send({
        ...body,
        conversationId,
        question: "fail",
        requestId: randomUUID(),
      })
      .expect(200);
    expect(failure.text).toContain("event: error");
    const path = base + "/" + conversationId;
    expect(
      (await client.get(path)).body.map((t: { status: string }) => t.status),
    ).toEqual(["complete", "interrupted"]);
    await client.get(path).set("owner", "two").expect(200, []);
    await client.get("/other/chats/" + conversationId).expect(200, []);
    repo.snapshotId = "new";
    repo.files = [];
    const source = path + "/" + body.requestId + "/source/%5BS1%5D";
    await client.get(source).expect(200, { text: chunk.text });
    await client.get(source).set("owner", "two").expect(404);
    await client
      .post(base)
      .send({ ...body, conversationId, requestId: randomUUID() })
      .expect(409);
  } finally {
    await mongoose.disconnect();
    await db.stop();
  }
}, 180000);
