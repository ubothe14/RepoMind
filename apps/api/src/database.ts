import { MongoMemoryServer } from "mongodb-memory-server-core";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const dbPath = resolve(".data/mongo");
await mkdir(dbPath, { recursive: true });
const db = await MongoMemoryServer.create({
  binary: { version: "7.0.24", downloadDir: resolve(".data/dev-mongo-bin") },
  instance: {
    dbPath,
    storageEngine: "wiredTiger",
    ip: "127.0.0.1",
    port: 27017,
    portGeneration: false,
  },
});
console.log("Local development MongoDB listening at " + db.getUri("repomind"));
for (const event of ["SIGINT", "SIGTERM"])
  process.once(event, async () => {
    await db.stop({ doCleanup: false, force: false });
    process.exit();
  });
