import { Router } from "express";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { appendUser, findUserByPackerId, getUsers, updateUser, deleteUser } from "../db.js";
import { createPackerToken } from "../lib/packerAuth.js";

const router = Router();

router.get("/", async (req, res) => {
  const result = await getUsers();
  if (!result.success) return res.status(503).json({ errors: result.error });
  res.json({ users: result.users });
});

router.put("/:id", async (req, res) => {
  const body = req.body || {};
  const packerId = String(req.params.id || "").trim().toUpperCase();
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim();
  const mobile = String(body.mobile || "").trim();
  const passcode = String(body.passcode || "").trim();
  if (!name) return res.status(400).json({ errors: "Name is required" });
  if (passcode && passcode.length < 6) return res.status(400).json({ errors: "Password must contain at least 6 characters" });

  const lookup = await findUserByPackerId(packerId);
  if (!lookup.success) return res.status(503).json({ errors: `Database is unavailable: ${lookup.error}` });
  if (!lookup.user) return res.status(404).json({ errors: "Packer not found" });

  const fields = { name, email, mobile };
  if (passcode) fields.passcodeHash = hashPasscode(passcode);
  const result = await updateUser(packerId, fields);
  if (!result.success) return res.status(result.error === "Packer not found" ? 404 : 503).json({ errors: result.error });
  res.json({ success: true, user: { id: packerId, name } });
});

router.delete("/:id", async (req, res) => {
  const packerId = String(req.params.id || "").trim().toUpperCase();
  const result = await deleteUser(packerId);
  if (!result.success) return res.status(result.error === "Packer not found" ? 404 : 503).json({ errors: result.error });
  res.json({ success: true });
});

function hashPasscode(passcode) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(passcode, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function verifyPasscode(passcode, storedHash) {
  const [algorithm, salt, expectedHex] = String(storedHash || "").split(":");
  if (algorithm !== "scrypt" || !salt || !expectedHex) return false;
  const actual = scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

router.post("/", async (req, res) => {
  const body = req.body || {};
  const action = String(body.action || "login").toLowerCase();
  const passcode = String(body.passcode || "").trim();

  // ── Register: ID is auto-generated; admin provides name/email/mobile/password ──
  if (action === "register") {
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim();
    const mobile = String(body.mobile || "").trim();
    if (!name) return res.status(400).json({ errors: "Name is required" });
    if (!passcode || passcode.length < 6) return res.status(400).json({ errors: "Password must contain at least 6 characters" });

    const packerId = `PKR-${Date.now().toString(36).toUpperCase()}`;
    const saved = await appendUser({ packerId, name, email, mobile, passcodeHash: hashPasscode(passcode), action: "registered" });
    if (!saved.success) return res.status(503).json({ errors: `Could not save packer: ${saved.error}` });
    return res.status(201).json({ success: true, user: { id: packerId, name, email, mobile } });
  }

  // ── Login: Packer ID + password ──
  if (action !== "login") return res.status(400).json({ errors: "Unsupported action" });
  const packerId = String(body.packerId || "").trim().toUpperCase();
  if (!packerId || !passcode) return res.status(400).json({ errors: "Packer ID and password are required" });

  const lookup = await findUserByPackerId(packerId);
  if (!lookup.success) return res.status(503).json({ errors: `Database is unavailable: ${lookup.error}` });
  if (!lookup.user || lookup.user.action === "disabled" || !verifyPasscode(passcode, lookup.user.passcodeHash)) {
    return res.status(401).json({ errors: "Invalid Packer ID or password" });
  }

  res.json({
    success: true,
    user: { id: lookup.user.packerId, name: lookup.user.name },
    token: createPackerToken(lookup.user),
  });
});

export default router;
