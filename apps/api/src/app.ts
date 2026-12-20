import { existsSync } from "node:fs";
import { repositoryRoutes } from "./repositories";
import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import { issueSession, authenticate, revokeSession, quota } from "./security";
import { randomBytes, createHash } from "node:crypto";

const schema = new mongoose.Schema(
  {
    provider: { type: String, required: true },
    providerSubject: { type: String, required: true },
    displayName: { type: String, required: true },
  },
  { timestamps: true },
);
schema.index({ provider: 1, providerSubject: 1 }, { unique: true });
const User = mongoose.model("User", schema);
const nonce = () => randomBytes(32).toString("base64url");
const cookie = { httpOnly: true, sameSite: "lax" as const, path: "/api/v1" };
export function createApp(
  origin: string,
  env: NodeJS.ProcessEnv,
  http = fetch,
) {
  const app = express();
  const api = express.Router();
  const callback = origin + "/api/v1/auth/github/callback";
  const {
    GITHUB_CLIENT_ID: id,
    GITHUB_CLIENT_SECRET: secret,
    JWT_SECRET: key,
  } = env;
  const configured = Boolean(id && secret && key && key.length >= 32);
  const online = () => mongoose.connection.readyState === 1;
  const pending = new Map<string, { verifier: string; expires: number }>();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set({
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
    if (!origin.endsWith(":5173"))
      res.set(
        "Content-Security-Policy",
        "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; font-src 'self' data:",
      );
    if (
      req.headers.host !== new URL(origin).host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.method !== "GET" && req.headers.origin !== origin)
    )
      return res.sendStatus(403);
    next();
  });
  app.use("/api/v1", cookieParser(), api);
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const required = configured || env.REPOMIND_REQUIRE_AUTH === "true";
  if (required && !configured)
    throw new Error(
      "GitHub OAuth credentials and a 32-character JWT secret are required.",
    );
  api.use(quota(240));
  api.use("/auth", quota(20));
  api.get("/session", async (req, res) => {
    const active = configured
      ? await authenticate(req.cookies.session, key!, origin)
      : null;
    if (!active && req.cookies.session && online())
      res.clearCookie("session", cookie);
    res.json({
      database: online(),
      configured,
      user: active ? { id: active.id, name: active.name } : null,
    });
  });
  api.get("/auth/github", (_req, res) => {
    if (!configured || !online())
      return res.status(503).json({ code: "AUTH_UNAVAILABLE" });
    for (const [s, v] of pending)
      if (v.expires <= Date.now()) pending.delete(s);
    if (pending.size >= 100) return res.sendStatus(429);
    const state = nonce(),
      verifier = nonce();
    pending.set(state, { verifier, expires: Date.now() + 600000 });
    res.cookie("oauth", state, { ...cookie, maxAge: 600000 });
    res.redirect(
      "https://github.com/login/oauth/authorize?" +
        new URLSearchParams({
          client_id: id!,
          redirect_uri: callback,
          state,
          code_challenge_method: "S256",
          code_challenge: createHash("sha256")
            .update(verifier)
            .digest("base64url"),
        }),
    );
  });
  api.get("/auth/github/callback", async (req, res) => {
    const { code, state } = req.query;
    const flow =
      typeof state === "string" &&
      state === req.cookies.oauth &&
      pending.get(state);
    if (!flow || flow.expires <= Date.now() || typeof code !== "string")
      return res.status(400).json({ code: "INVALID_OAUTH_CALLBACK" });
    pending.delete(req.cookies.oauth);
    res.clearCookie("oauth", cookie);
    try {
      const token = await http("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({
          client_id: id!,
          client_secret: secret!,
          code,
          redirect_uri: callback,
          code_verifier: flow.verifier,
        }),
      });
      const { access_token } = await token.json();
      if (!token.ok || !access_token) throw Error();
      const profile = await http("https://api.github.com/user", {
        headers: { Authorization: "Bearer " + access_token },
        signal: AbortSignal.timeout(10000),
      });
      const data = await profile.json();
      if (
        !profile.ok ||
        !Number.isSafeInteger(data.id) ||
        typeof data.login !== "string" ||
        !online()
      )
        throw Error();
      const user = await User.findOneAndUpdate(
        { provider: "github", providerSubject: String(data.id) },
        { $set: { displayName: data.login } },
        { upsert: true, returnDocument: "after", runValidators: true },
      );
      const session = await issueSession(
        String(user._id),
        user.displayName,
        key!,
        origin,
      );
      res
        .cookie("session", session, { ...cookie, maxAge: 3600000 })
        .redirect("/");
    } catch {
      res.redirect("/?auth=failed");
    }
  });
  api.post("/auth/logout", async (req, res) => {
    if (configured && req.cookies.session) {
      if (!online())
        return res
          .status(503)
          .json({ message: "Reconnect MongoDB to revoke this session." });
      await revokeSession(req.cookies.session, key!, origin);
    }
    res.clearCookie("session", cookie).sendStatus(204);
  });
  const expensive = quota(30);
  api.use(async (req, res, next) => {
    const user = configured
      ? await authenticate(req.cookies.session, key!, origin)
      : null;
    if (required && !user)
      return res
        .status(401)
        .json({ message: "Sign in with GitHub to access your workspace." });
    res.locals.ownerId = user?.id || "local";
    if (req.method !== "GET" || req.path.endsWith("/analysis"))
      return expensive(req, res, next);
    next();
  }, repositoryRoutes(http));
  const safeError: express.ErrorRequestHandler = (_error, _req, res, next) => {
    if (res.headersSent) return next(_error);
    res.status(503).json({ message: "Service unavailable. Please retry." });
  };
  api.use(safeError);
  api.use((_req, res) => res.status(404).json({ code: "NOT_FOUND" }));
  if (!origin.endsWith(":5173")) {
    app.use("/assets", (req, res, next) => {
      if (/^\/[\w.-]+\.(js|css)$/.test(req.path)) {
        res.vary("Accept-Encoding");
        if (
          req.acceptsEncodings("gzip") === "gzip" &&
          existsSync("apps/web/dist/assets" + req.path + ".gz")
        ) {
          res.type(req.path.endsWith(".css") ? "css" : "js");
          res.set("Content-Encoding", "gzip");
          req.url = req.path + ".gz";
        }
      }
      next();
    });
    app.use(
      "/assets",
      express.static("apps/web/dist/assets", { immutable: true, maxAge: "1y" }),
    );
    app.use(express.static("apps/web/dist"));
  }
  return app;
}
