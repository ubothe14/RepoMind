import type { RequestHandler } from "express";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";

const sessions = mongoose.model(
  "LoginSession",
  new mongoose.Schema({
    _id: String,
    ownerId: { type: String, required: true },
    expiresAt: { type: Date, expires: 0, required: true },
  }),
);
export async function issueSession(
  ownerId: string,
  name: string,
  key: string,
  audience: string,
) {
  const jwtid = randomUUID();
  const token = jwt.sign({ name }, key, {
    subject: ownerId,
    issuer: "repomind",
    audience,
    expiresIn: "1h",
    jwtid,
  });
  await sessions.create({
    _id: jwtid,
    ownerId,
    expiresAt: new Date(Date.now() + 3600000),
  });
  return token;
}
export async function authenticate(
  token: unknown,
  key: string,
  audience: string,
) {
  if (typeof token !== "string" || mongoose.connection.readyState !== 1)
    return null;
  let claims;
  try {
    claims = jwt.verify(token, key, {
      algorithms: ["HS256"],
      issuer: "repomind",
      audience,
    });
  } catch {
    return null;
  }
  if (
    typeof claims === "string" ||
    !claims.jti ||
    !claims.sub ||
    typeof claims.name !== "string"
  )
    return null;
  const session = await sessions.exists({
    _id: claims.jti,
    ownerId: claims.sub,
    expiresAt: { $gt: new Date() },
  });
  return session
    ? { id: claims.sub, name: claims.name, jti: claims.jti }
    : null;
}
export async function revokeSession(
  token: unknown,
  key: string,
  audience: string,
) {
  const user = await authenticate(token, key, audience);
  if (user) await sessions.deleteOne({ _id: user.jti, ownerId: user.id });
}
// Single-process limits for this loopback installation. Never trust forwarded client IDs.
export function quota(limit: number, interval = 60000): RequestHandler {
  const buckets = new Map<string, { until: number; count: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const id = String(res.locals.ownerId || req.socket.remoteAddress);
    const bucket = buckets.get(id);
    if (!bucket || bucket.until <= now) {
      for (const [k, v] of buckets) if (v.until <= now) buckets.delete(k);
      buckets.set(id, { until: now + interval, count: 1 });
    } else if (++bucket.count > limit) {
      res
        .set("Retry-After", String(Math.ceil((bucket.until - now) / 1000)))
        .status(429)
        .json({ message: "Request limit reached. Please retry shortly." });
      return;
    }
    next();
  };
}
