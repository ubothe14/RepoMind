import dotenv from "dotenv";
import mongoose from "mongoose";
import { createApp } from "./app";
dotenv.config({ quiet: true });
const serve = process.argv.includes("--serve");
const port = serve ? Number(process.env.REPOMIND_PORT || 4100) : 4100;
if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 5173)
  throw Error("Invalid REPOMIND_PORT");
const origin = serve ? "http://127.0.0.1:" + port : "http://127.0.0.1:5173";
const app = createApp(origin, process.env);
app.listen(port, "127.0.0.1", () =>
  console.log("RepoMind API listening on 127.0.0.1:" + port),
);
async function connect() {
  try {
    await mongoose.connect(
      process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/repomind",
      { serverSelectionTimeoutMS: 3000 },
    );
  } catch {
    console.warn("MongoDB unavailable. Retrying in 30 seconds.");
    setTimeout(connect, 30000);
  }
}
void connect();
