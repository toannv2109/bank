"use strict";
const crypto = require("node:crypto");
const COOKIE_NAME = "__Host-bank_session";
const SESSION_SECONDS = 24 * 60 * 60;

function getConfig(env = process.env) {
  const username = env.ADMIN_USERNAME;
  const password = env.ADMIN_PASSWORD;
  const secret = env.SESSION_SECRET;
  if (!username || username.length > 100 || !password || password.length < 12 || password.length > 512 ||
      !secret || secret.length < 32) return null;
  // Bind sessions to the configured account; changing any of these values invalidates previous cookies.
  const key = crypto.createHmac("sha256", secret)
    .update(JSON.stringify(["bank-admin-v9", username, password])).digest();
  return { username, password, key };
}
function equal(a, b) {
  return crypto.timingSafeEqual(
    crypto.createHash("sha256").update(a).digest(),
    crypto.createHash("sha256").update(b).digest()
  );
}
function validCredentials(config, username, password) {
  if (typeof username !== "string" || typeof password !== "string" ||
      username.length > 100 || password.length > 512) return false;
  const userOK = equal(username, config.username);
  const passOK = equal(password, config.password);
  return userOK && passOK;
}
function sign(config, payload) {
  return crypto.createHmac("sha256", config.key).update(payload).digest("base64url");
}
function createSession(config, now = Date.now()) {
  const expiresAt = now + SESSION_SECONDS * 1000;
  const payload = Buffer.from(JSON.stringify({
    v: 1, exp: expiresAt, nonce: crypto.randomBytes(24).toString("base64url")
  })).toString("base64url");
  return { token: payload + "." + sign(config, payload), expiresAt };
}
function readSessionToken(config, token, now = Date.now()) {
  if (!config || typeof token !== "string" || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) ||
      !/^[A-Za-z0-9_-]{43}$/.test(parts[1]) || !equal(sign(config, parts[0]), parts[1])) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (p.v !== 1 || !Number.isSafeInteger(p.exp) || p.exp <= now ||
        typeof p.nonce !== "string" || p.nonce.length !== 32) return null;
    return { expiresAt: p.exp };
  } catch { return null; }
}
function requestSession(req, config = getConfig(), now = Date.now()) {
  const pairs = String(req.headers.cookie || "").split(";").map(x => x.trim());
  const tokens = pairs.filter(x => x.startsWith(COOKIE_NAME + "="));
  // Reject ambiguous duplicate cookies rather than picking an arbitrary value.
  if (tokens.length !== 1) return null;
  return readSessionToken(config, tokens[0].slice(COOKIE_NAME.length + 1), now);
}
function sessionCookie(token, seconds = SESSION_SECONDS) {
  return COOKIE_NAME + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + seconds;
}
function sameOriginPost(req) {
  if (req.headers["x-bank-request"] !== "1" || !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) return false;
  const host = req.headers.host;
  if (!host || typeof req.headers.origin !== "string") return false;
  // Accept HTTP only for an explicitly local development host.
  const development = !process.env.VERCEL && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  const allowed = (development ? ["http://" + host, "https://" + host] : ["https://" + host]);
  return allowed.includes(req.headers.origin);
}
module.exports = { getConfig, validCredentials, createSession, readSessionToken, requestSession,
  sessionCookie, sameOriginPost, COOKIE_NAME, SESSION_SECONDS };
