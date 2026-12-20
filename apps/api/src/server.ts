import dotenv from "dotenv";
import mongoose from "mongoose";
import { createApp } from "./app";
dotenv.config({ quiet: true });
const origin = process.argv.includes("--serve")
  ? "http://127.0.0.1:4100"
  : "http://127.0.0.1:5173";
const app = createApp(origin, process.env);
app.listen(4100, "127.0.0.1", () =>
  console.log("RepoMind API listening on 127.0.0.1:4100"),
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
