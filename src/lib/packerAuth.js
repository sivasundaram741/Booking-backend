import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function signingSecret() {
  const secret = process.env.PACKER_SESSION_SECRET;
  if (!secret) throw new Error("PACKER_SESSION_SECRET is not configured");
  return secret;
}

function encode(value) {
  return Buffer.from(value).toString("base64url");
}

function signature(payload) {
  return createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

export function createPackerToken(user) {
  const payload = encode(JSON.stringify({
    id: user.packerId,
    name: user.name,
    expiresAt: Date.now() + SESSION_TTL_MS,
  }));
  return `${payload}.${signature(payload)}`;
}

export function verifyPackerToken(token) {
  try {
    const [payload, suppliedSignature] = String(token || "").split(".");
    if (!payload || !suppliedSignature) return null;

    const expected = Buffer.from(signature(payload));
    const supplied = Buffer.from(suppliedSignature);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;

    const user = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!user.id || !user.name || !user.expiresAt || user.expiresAt <= Date.now()) return null;
    return user;
  } catch {
    return null;
  }
}
