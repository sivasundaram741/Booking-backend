// Shared passcode hashing (scrypt) used by packer and admin accounts.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/** Returns a `scrypt:salt:hash` string. Never store plain passwords. */
export function hashPasscode(passcode) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(passcode, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

/** Constant-time check of a passcode against a stored `scrypt:salt:hash`. */
export function verifyPasscode(passcode, storedHash) {
  const [algorithm, salt, expectedHex] = String(storedHash || "").split(":");
  if (algorithm !== "scrypt" || !salt || !expectedHex) return false;
  const actual = scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
