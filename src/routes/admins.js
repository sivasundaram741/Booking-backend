import { Router } from "express";
import { appendAdmin, findAdminByEmail, getAdmins, updateAdmin, deleteAdmin } from "../db.js";
import { hashPasscode, verifyPasscode } from "../lib/passwords.js";
import { createAdminToken } from "../lib/adminAuth.js";

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get("/", async (req, res) => {
  const result = await getAdmins();
  if (!result.success) return res.status(503).json({ errors: result.error });
  res.json({ admins: result.admins });
});

router.put("/:email", async (req, res) => {
  const body = req.body || {};
  const email = String(req.params.email || "").trim().toLowerCase();
  const name = String(body.name || "").trim();
  const mobile = String(body.mobile || "").trim();
  const password = String(body.password || "").trim();
  if (!name) return res.status(400).json({ errors: "Name is required" });
  if (password && password.length < 6) return res.status(400).json({ errors: "Password must contain at least 6 characters" });

  const lookup = await findAdminByEmail(email);
  if (!lookup.success) return res.status(503).json({ errors: `Database is unavailable: ${lookup.error}` });
  if (!lookup.admin) return res.status(404).json({ errors: "Admin not found" });

  const fields = { name, mobile };
  if (password) fields.passcodeHash = hashPasscode(password);
  const result = await updateAdmin(email, fields);
  if (!result.success) return res.status(result.error === "Admin not found" ? 404 : 503).json({ errors: result.error });
  res.json({ success: true, admin: { email, name } });
});

router.delete("/:email", async (req, res) => {
  const email = String(req.params.email || "").trim().toLowerCase();
  const result = await deleteAdmin(email);
  if (!result.success) {
    const status = result.locked ? 409 : result.error === "Admin not found" ? 404 : 503;
    return res.status(status).json({ errors: result.error });
  }
  res.json({ success: true });
});

router.post("/", async (req, res) => {
  const body = req.body || {};
  const action = String(body.action || "login").toLowerCase();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "").trim();

  if (!email || !password) return res.status(400).json({ errors: "Email and password are required" });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ errors: "Enter a valid email address" });
  if (password.length < 6) return res.status(400).json({ errors: "Password must contain at least 6 characters" });

  const lookup = await findAdminByEmail(email);
  if (!lookup.success) return res.status(503).json({ errors: `Database is unavailable: ${lookup.error}` });

  if (action === "register") {
    const name = String(body.name || "").trim();
    const mobile = String(body.mobile || "").trim();
    if (!name) return res.status(400).json({ errors: "Name is required" });
    if (lookup.admin) return res.status(409).json({ errors: "That email is already registered" });

    const saved = await appendAdmin({ email, name, mobile, passcodeHash: hashPasscode(password) });
    if (!saved.success) return res.status(saved.error?.includes("already") ? 409 : 503).json({ errors: saved.error });
    return res.status(201).json({ success: true, admin: { email, name, mobile } });
  }

  if (action !== "login") return res.status(400).json({ errors: "Unsupported action" });
  if (!lookup.admin || !verifyPasscode(password, lookup.admin.passcodeHash)) {
    return res.status(401).json({ errors: "Invalid email or password" });
  }

  res.json({
    success: true,
    admin: { email: lookup.admin.email, name: lookup.admin.name },
    token: createAdminToken(lookup.admin),
  });
});

export default router;
