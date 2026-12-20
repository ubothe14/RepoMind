import { test, expect, vi } from "vitest";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { createApp } from "../apps/api/src/app";
const origin = "http://127.0.0.1:5173";
const host = { Host: "127.0.0.1:5173" };
test("local mode and origin guards", async () => {
  const client = request(createApp(origin, {}));
  await client
    .get("/api/v1/session")
    .set(host)
    .expect(200, { database: false, configured: false, user: null });
  await client.get("/api/v1/session").set("Host", "evil.example").expect(403);
  await client.post("/api/v1/auth/logout").set(host).expect(403);
  await client.get("/api/v1/auth/github").set(host).expect(503);
  await client
    .get("/api/v1/auth/github/callback?code=x&state=x")
    .set(host)
    .expect(400);
});
test("persists GitHub identity, rejects replay and clears session", async () => {
  const db = await MongoMemoryServer.create();
  try {
    await mongoose.connect(db.getUri());
    const http = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: "fixture" }))
      .mockResolvedValueOnce(Response.json({ id: 23, login: "dev" }));
    const client = request(
      createApp(
        origin,
        {
          GITHUB_CLIENT_ID: "id",
          GITHUB_CLIENT_SECRET: "secret",
          JWT_SECRET: "x".repeat(32),
        },
        http,
      ),
    );
    const start = await client.get("/api/v1/auth/github").set(host).expect(302);
    const state = new URL(start.headers.location).searchParams.get("state");
    const callback = "/api/v1/auth/github/callback?code=123&state=" + state;
    const result = await client
      .get(callback)
      .set(host)
      .set("Cookie", "oauth=" + state)
      .expect(302);
    await client
      .get(callback)
      .set(host)
      .set("Cookie", "oauth=" + state)
      .expect(400);
    const session = result.headers["set-cookie"][1].split(";")[0];
    const me = await client
      .get("/api/v1/session")
      .set(host)
      .set("Cookie", session)
      .expect(200);
    expect(me.body.user.name).toBe("dev");
    expect(await mongoose.model("User").countDocuments()).toBe(1);
    await client
      .post("/api/v1/auth/logout")
      .set(host)
      .set("Origin", origin)
      .set("Cookie", session)
      .expect(204)
      .expect("set-cookie", /session=;/);
    await client
      .get("/api/v1/repositories")
      .set(host)
      .set("Cookie", session)
      .expect(401);
  } finally {
    await mongoose.disconnect();
    await db.stop();
  }
}, 180000);
