"use strict";
const { getConfig, validCredentials, createSession, requestSession, sessionCookie,
  sameOriginPost } = require("../server/auth-session.cjs");

// Best-effort per-function-instance throttling. A distributed production limit
// can be configured at the edge; in-memory counters do not span Vercel instances.
const failures = new Map();
const WINDOW = 10 * 60 * 1000;
const MAX_FAILURES = 8;
function clientKey(req) {
  return String(req.headers["x-vercel-forwarded-for"] || req.socket?.remoteAddress || "unknown").slice(0, 128);
}
function attemptState(key, now) {
  let state = failures.get(key);
  if (state && state.until <= now) { failures.delete(key); state = null; }
  return state;
}
function recordFailure(key, now) {
  for (const [k, v] of failures) if (v.until <= now) failures.delete(k);
  let state = attemptState(key, now);
  if (!state) {
    if (failures.size >= 5000) failures.delete(failures.keys().next().value);
    state = { count: 0, until: now + WINDOW };
    failures.set(key, state);
  }
  state.count++;
}
function send(res, status, body) {
  res.statusCode = status;
  res.end(JSON.stringify(body));
}
function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Vary", "Cookie");
  const config = getConfig();
  if (req.method === "GET") {
    const session = requestSession(req, config);
    return send(res, 200, { authenticated: Boolean(session), configured: Boolean(config),
      ...(session || {}) });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "METHOD_NOT_ALLOWED" });
  }
  if (!sameOriginPost(req)) return send(res, 403, { error: "FORBIDDEN" });
  if (Number(req.headers["content-length"] || 0) > 4096) return send(res, 413, { error: "PAYLOAD_TOO_LARGE" });
  let body = req.body;
  if (typeof body === "string") {
    if (Buffer.byteLength(body) > 4096) return send(res, 413, { error: "PAYLOAD_TOO_LARGE" });
    try { body = JSON.parse(body); } catch { return send(res, 400, { error: "BAD_REQUEST" }); }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, { error: "BAD_REQUEST" });
  if (body.action === "logout") {
    res.setHeader("Set-Cookie", sessionCookie("", 0));
    return send(res, 200, { authenticated: false });
  }
  if (body.action !== "login") return send(res, 400, { error: "BAD_REQUEST" });
  if (!config) return send(res, 503, { error: "NOT_CONFIGURED" });
  const now = Date.now(), key = clientKey(req);
  const state = attemptState(key, now);
  if (state && state.count >= MAX_FAILURES) {
    res.setHeader("Retry-After", String(Math.ceil((state.until - now) / 1000)));
    return send(res, 429, { error: "TOO_MANY_ATTEMPTS" });
  }
  if (!validCredentials(config, body.username, body.password)) {
    recordFailure(key, now);
    return send(res, 401, { error: "INVALID_CREDENTIALS" });
  }
  failures.delete(key);
  const session = createSession(config, now);
  res.setHeader("Set-Cookie", sessionCookie(session.token));
  return send(res, 200, { authenticated: true, expiresAt: session.expiresAt });
}
module.exports = handler;
