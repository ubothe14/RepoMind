import { repositoryRoutes } from "./repositories";
import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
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
  api.get("/session", (req, res) => {
    let user = null;
    if (configured && req.cookies.session) {
      try {
        const claims = jwt.verify(req.cookies.session, key!, {
          algorithms: ["HS256"],
          issuer: "repomind",
          audience: origin,
        });
        if (typeof claims === "object")
          user = { id: claims.sub, name: claims.name };
      } catch {
        res.clearCookie("session", cookie);
      }
    }
    res.json({ database: online(), configured, user });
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
        { upsert: true, new: true, runValidators: true },
      );
      const session = jwt.sign({ name: user.displayName }, key!, {
        subject: String(user._id),
        issuer: "repomind",
        audience: origin,
        expiresIn: "1h",
      });
      res
        .cookie("session", session, { ...cookie, maxAge: 3600000 })
        .redirect("/");
    } catch {
      res.redirect("/?auth=failed");
    }
  });
  api.post("/auth/logout", (_req, res) => {
    res.clearCookie("session", cookie).sendStatus(204);
  });
  api.use((req, res, next) => {
    res.locals.ownerId = "local";
    if (configured && req.cookies.session) {
      try {
        const claims = jwt.verify(req.cookies.session, key!, {
          algorithms: ["HS256"],
          issuer: "repomind",
          audience: origin,
        });
        if (typeof claims !== "object" || !claims.sub) throw Error();
        res.locals.ownerId = claims.sub;
      } catch {
        res.status(401).json({ message: "Session expired. Reload the page." });
        return;
      }
    }
    next();
  }, repositoryRoutes(http));
  api.use((_req, res) => res.status(404).json({ code: "NOT_FOUND" }));
  if (!origin.endsWith(":5173")) app.use(express.static("apps/web/dist"));
  return app;
}
