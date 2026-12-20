import { defineConfig } from "@playwright/test";
const built = process.env.TEST_BUILT === "1";
const baseURL = built ? "http://127.0.0.1:4174" : "http://127.0.0.1:5173";
export default defineConfig({
  workers: 1,
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  webServer: {
    command: built ? "npm run start" : "npm run dev",
    url: baseURL,
    reuseExistingServer: true,
    env: { REPOMIND_PORT: "4174" },
  },
  use: { baseURL, channel: process.env.BROWSER_CHANNEL || "chromium" },
});
