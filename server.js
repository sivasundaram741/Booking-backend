import "dotenv/config";
import express from "express";
import cors from "cors";
import { connect } from "./src/db.js";
import bookings from "./src/routes/bookings.js";
import packing from "./src/routes/packing.js";
import users from "./src/routes/users.js";
import admins from "./src/routes/admins.js";

const PORT = process.env.PORT || 4000;

// Explicit origins from env (comma-separated), plus auto-allow localhost and
// private LAN ranges on any port so the app works from phones/other devices in dev.
const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return true; // same-origin / curl / server-to-server
  if (allowedOrigins.includes(origin)) return true;
  try {
    const { hostname } = new URL(origin);
    if (hostname === "localhost" || hostname === "127.0.0.1") return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  } catch {
    /* malformed origin */
  }
  return false;
}

const app = express();
app.use(cors({ origin: (origin, cb) => cb(null, isAllowedOrigin(origin)) }));
app.use(express.json());

app.get("/health", (req, res) => res.json({ ok: true }));
app.use("/api/bookings", bookings);
app.use("/api/packing", packing);
app.use("/api/users", users);
app.use("/api/admins", admins);

app.use((req, res) => res.status(404).json({ errors: "Not found" }));

connect()
  .then(() => {
    app.listen(PORT, () => console.log(`Backend listening on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error("Failed to connect to MongoDB:", err.message);
    process.exit(1);
  });
