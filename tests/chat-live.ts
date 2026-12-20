import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { createApp } from "../apps/api/src/app";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const db = await MongoMemoryServer.create();
const cases = [
  [
    "profile",
    "profileHandler",
    "readProfile",
    "Where does profileHandler read profile data?",
  ],
  [
    "profileAdmin",
    "profileAdminHandler",
    "updateProfile",
    "What does profileAdminHandler call to save a profile?",
  ],
  [
    "session",
    "verifySession",
    "verifyToken",
    "Which function does verifySession call?",
  ],
  ["logout", "signOut", "removeCookie", "Which function does signOut call?"],
  ["uploads", "uploadFile", "storeBlob", "How does uploadFile persist bytes?"],
  [
    "billing",
    "payInvoice",
    "chargeCard",
    "What function does payInvoice call?",
  ],
  ["posts", "publishPost", "savePost", "Where does publishPost save posts?"],
  ["images", "resizeImage", "scalePixels", "What helper does resizeImage use?"],
  [
    "metrics",
    "recordMetric",
    "writeCounter",
    "How does recordMetric write its counter?",
  ],
  [
    "settings",
    "editPreferences",
    "savePreferences",
    "What does editPreferences call?",
  ],
];
const absent = [
  "Where is Slack OAuth configured?",
  "Which function sends SMS alerts?",
  "How does the project create PDFs?",
  "Where does the server send password reset emails?",
  "Which module handles Redis caching?",
];
try {
  await mongoose.connect(db.getUri());
  const origin = "http://127.0.0.1:5173";
  const client = request(createApp(origin, {}));
  const headers = { Host: "127.0.0.1:5173", Origin: origin };
  const files = cases.map(([name]) => ({ path: name + ".ts", sha: name }));
  const repo = await mongoose
    .model("Repository")
    .create({
      ownerId: "local",
      githubId: 1,
      branch: "main",
      snapshotId: "abc",
      commitSha: "1".repeat(40),
      fullName: "fixture/test",
      files,
    });
  await mongoose
    .model("SourceBlob")
    .create(
      cases.map(([name, fn, helper]) => ({
        _id: "local:1:" + name,
        text:
          "export function " +
          fn +
          "(input: string) {\n  return " +
          helper +
          "(input);\n}",
      })),
    );
  const path = "/api/v1/repositories/" + repo._id;
  try {
    await client
      .post(path + "/index")
      .set(headers)
      .send({ snapshotId: "abc" })
      .expect(200);
    let correct = 0,
      abstained = 0,
      invalid = 0;
    for (const [name, , helper, question] of [
      ...cases,
      ...absent.map((q) => ["", "", "", q]),
    ]) {
      const response = await client
        .post(path + "/chats")
        .set(headers)
        .send({ snapshotId: "abc", question, requestId: randomUUID() })
        .expect(200);
      const frames = response.text.trim().split("\n\n");
      const last = JSON.parse(frames.at(-1)!.split("data: ")[1]);
      if (!last.status) throw Error(last.message);
      console.log(
        name || question,
        last.status,
        last.answer.slice(0, 160),
        last.citations.map((c: { path: string }) => c.path),
      );
      if (!name && last.status === "insufficient_evidence") abstained++;
      if (
        name &&
        last.answer.includes(helper) &&
        last.citations.some((c: { path: string }) => c.path === name + ".ts")
      )
        correct++;
      for (const c of last.citations) {
        const source = await client
          .get(
            path +
              "/chats/" +
              last.conversationId +
              "/" +
              last.requestId +
              "/source/" +
              encodeURIComponent(c.label),
          )
          .set(headers);
        if (
          source.status !== 200 ||
          c.startLine !== 1 ||
          c.endLine !== 3 ||
          (!source.body.text.includes(c.path.replace(".ts", "")) &&
            !source.body.text.includes(
              cases.find((a) => a[0] + ".ts" === c.path)?.[1],
            ))
        )
          invalid++;
      }
    }
    console.log({ correct, abstained, invalid });
    assert.ok(correct >= 8 && abstained === 5 && invalid === 0);
  } finally {
    await client
      .delete(path + "/index")
      .set(headers)
      .send({ snapshotId: "abc" });
  }
} finally {
  await mongoose.disconnect();
  await db.stop();
}
