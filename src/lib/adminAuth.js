import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function signingSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET || process.env.PACKER_SESSION_SECRET;
  if (!secret) throw new Error("ADMIN_SESSION_SECRET is not configured");
  return secret;
}

function encode(value) {
  return Buffer.from(value).toString("base64url");
}

function signature(payload) {
  return createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

export function createAdminToken(admin) {
  const payload = encode(JSON.stringify({
    email: admin.email,
    name: admin.name,
    role: "admin",
    expiresAt: Date.now() + SESSION_TTL_MS,
  }));
  return `${payload}.${signature(payload)}`;
}

export function verifyAdminToken(token) {
  try {
    const [payload, suppliedSignature] = String(token || "").split(".");
    if (!payload || !suppliedSignature) return null;

    const expected = Buffer.from(signature(payload));
    const supplied = Buffer.from(suppliedSignature);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;

    const admin = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!admin.email || !admin.name || !admin.expiresAt || admin.expiresAt <= Date.now()) return null;
    return admin;
  } catch {
    return null;
  }
}
