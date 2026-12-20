import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
const dir = resolve(".data/rag");
const service = process.argv[2];
const ollama = service === "ollama";
if (!ollama && service !== "chroma") throw Error("Choose ollama or chroma.");
const binary = resolve(
  dir,
  ollama ? "ollama/ollama.exe" : "venv/Scripts/chroma.exe",
);
if (!existsSync(binary))
  throw Error("Local Windows runtime missing. See README.md for setup.");
const proc = spawn(
  binary,
  ollama
    ? ["serve"]
    : ["run", "--host", "127.0.0.1", "--port", "8000", "--path", "chroma"],
  {
    cwd: dir,
    stdio: "inherit",
    env: {
      ...process.env,
      OLLAMA_HOST: "127.0.0.1:11434",
      OLLAMA_MODELS: resolve(dir, "models"),
      OLLAMA_NO_CLOUD: "1",
      ANONYMIZED_TELEMETRY: "False",
    },
  },
);
proc.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
