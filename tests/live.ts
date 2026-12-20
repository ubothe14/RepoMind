import { createApp } from "../apps/api/src/app";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import request from "supertest";
const db = await MongoMemoryServer.create();
try {
  await mongoose.connect(db.getUri());
  const origin = "http://127.0.0.1:5173";
  const client = request(createApp(origin, {}));
  const headers = { Host: "127.0.0.1:5173", Origin: origin };
  const url = "https://github.com/ubothe14/RepoMind";
  const resolve = await client
    .post("/api/v1/github/resolve")
    .set(headers)
    .send({ url });
  console.log(resolve.status, resolve.body);
  if (resolve.status !== 200) throw Error("Resolution failed");
  const result = await client
    .post("/api/v1/repositories")
    .set(headers)
    .send({ url, branch: resolve.body.defaultBranch });
  console.log(result.status, result.body);
  if (result.status !== 201) throw Error("Import failed");
  const path = "/api/v1/repositories/" + result.body.id;
  const repo = (await client.get(path).set(headers)).body;
  console.log(repo.commitSha, repo.files.length, repo.excluded.length);
  const resultAnalysis = await client
    .get(path + "/analysis?snapshotId=" + repo.snapshotId)
    .set(headers)
    .expect(200);
  const { languages, edges, technologies, symbols } = resultAnalysis.body;
  console.log(languages, edges.length, symbols.length, [
    ...new Set(technologies.map((t: { name: string }) => t.name)),
  ]);
  if (!edges.length || !symbols.length || !technologies.length)
    throw Error("Missing analysis");
  const file = repo.files.find((x: { path: string }) => x.path === "README.md");
  await client
    .get(path + "/files/" + file._id + "?snapshotId=" + repo.snapshotId)
    .set(headers)
    .expect(200);
  await client
    .post(path + "/sync")
    .set(headers)
    .send({})
    .expect(200, { id: result.body.id, unchanged: true });
  console.log("Live smoke passed");
} finally {
  await mongoose.disconnect();
  await db.stop();
}
