// ─── MongoDB Data Layer ─────────────────────────────────────────────────────
// Connection management plus all booking / packing / user persistence helpers.
// Each helper returns a { success, ... } shape so routes can map failures to
// HTTP status codes uniformly.

import { MongoClient } from "mongodb";
import { hashPasscode } from "./lib/passwords.js";

const URI = process.env.MONGODB_URI || "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB || "booking_hub";

let client;
let db;

/** Establishes the connection, ensures indexes, and seeds a default admin. */
export async function connect() {
  if (db) return db;
  client = new MongoClient(URI);
  await client.connect();
  db = client.db(DB_NAME);
  await Promise.all([
    db.collection("bookings").createIndex({ bookingId: 1 }, { unique: true }),
    db.collection("users").createIndex({ packerId: 1 }, { unique: true }),
    db.collection("packing").createIndex({ createdAt: -1 }),
  ]);
  // Admins now log in by email — migrate any legacy username-only records.
  const legacy = await db.collection("admins").find({ $or: [{ email: { $exists: false } }, { email: "" }] }).project({ username: 1 }).toArray();
  for (const a of legacy) {
    const uname = (a.username || "admin").toLowerCase();
    const email = uname === "admin" ? "admin@admin.com" : `${uname}@local`;
    await db.collection("admins").updateOne({ _id: a._id }, { $set: { email } });
  }
  await db.collection("admins").dropIndex("username_1").catch(() => {});
  await db.collection("admins").createIndex({ email: 1 }, { unique: true });
  await seedDefaultAdmin();
  return db;
}

/** Bootstraps a default admin (admin@admin.com / admin123) when none exist yet. */
async function seedDefaultAdmin() {
  try {
    const count = await db.collection("admins").countDocuments();
    if (count === 0) {
      await db.collection("admins").insertOne({
        email: "admin@admin.com",
        name: "Administrator",
        mobile: "",
        passcodeHash: hashPasscode("admin123"),
        seed: true,
        createdAt: new Date(),
      });
      console.log("[db] seeded default admin (admin@admin.com / admin123)");
    }
  } catch (err) {
    console.error("[db] seedDefaultAdmin failed:", err.message);
  }
}

function getDb() {
  if (!db) throw new Error("Database not connected");
  return db;
}

// ─── Bookings ─────────────────────────────────────────────────────────────
export async function appendBooking({
  bookingId,
  customerName,
  email,
  phone = "",
  description,
  status = "Booked",
  notes = "",
  createdBy = "",
  paymentType = "",
  totalAmount = 0,
  paymentStatus = "Unpaid",
}) {
  try {
    await getDb().collection("bookings").insertOne({
      bookingId: String(bookingId || ""),
      customerName: customerName || "",
      email: email || "",
      phone: phone || "",
      description: description || "",
      status,
      notes: notes || "",
      createdBy: createdBy || "",
      paymentType: paymentType || "",
      totalAmount: Number(totalAmount) || 0,
      paymentStatus: paymentStatus === "Paid" ? "Paid" : "Unpaid",
      createdAt: new Date(),
    });
    return { success: true };
  } catch (err) {
    console.error("[db] appendBooking failed:", err.message);
    return { success: false, error: err.message };
  }
}

export async function getBookings() {
  try {
    const docs = await getDb()
      .collection("bookings")
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
    const bookings = docs.map((doc) => ({
      timestamp: doc.createdAt ? doc.createdAt.toISOString() : "",
      bookingId: doc.bookingId || "",
      customerName: doc.customerName || "",
      email: doc.email || "",
      phone: doc.phone || "",
      description: doc.description || "",
      status: doc.status || "Booked",
      notes: doc.notes || "",
      createdBy: doc.createdBy || "",
      paymentType: doc.paymentType || "",
      totalAmount: Number(doc.totalAmount) || 0,
      paymentStatus: doc.paymentStatus === "Paid" ? "Paid" : "Unpaid",
    }));
    return { success: true, bookings };
  } catch (err) {
    console.error("[db] getBookings failed:", err.message);
    return { success: false, error: err.message };
  }
}

export async function updateBookingStatus(bookingId, status) {
  try {
    const result = await getDb()
      .collection("bookings")
      .updateOne({ bookingId: String(bookingId) }, { $set: { status } });
    if (result.matchedCount === 0) {
      return { success: false, error: "Booking not found" };
    }
    return { success: true };
  } catch (err) {
    console.error("[db] updateBookingStatus failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Updates editable fields — only while the booking is still "Booked". */
export async function updateBooking(bookingId, fields) {
  try {
    const set = {};
    for (const k of ["customerName", "email", "phone", "description", "notes", "paymentType"]) {
      if (k in fields) set[k] = fields[k] || "";
    }
    if ("totalAmount" in fields) set.totalAmount = Number(fields.totalAmount) || 0;
    const result = await getDb()
      .collection("bookings")
      .updateOne({ bookingId: String(bookingId), status: "Booked" }, { $set: set });
    if (result.matchedCount === 0) {
      return { success: false, error: "Only bookings with status 'Booked' can be edited", locked: true };
    }
    return { success: true };
  } catch (err) {
    console.error("[db] updateBooking failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Deletes a booking — only while it is still "Booked". */
export async function deleteBooking(bookingId) {
  try {
    const result = await getDb().collection("bookings").deleteOne({ bookingId: String(bookingId), status: "Booked" });
    if (result.deletedCount === 0) {
      return { success: false, error: "Only bookings with status 'Booked' can be deleted", locked: true };
    }
    return { success: true };
  } catch (err) {
    console.error("[db] deleteBooking failed:", err.message);
    return { success: false, error: err.message };
  }
}

export async function updateBookingPayment(bookingId, paymentStatus) {
  try {
    const result = await getDb()
      .collection("bookings")
      .updateOne({ bookingId: String(bookingId) }, { $set: { paymentStatus: paymentStatus === "Paid" ? "Paid" : "Unpaid" } });
    if (result.matchedCount === 0) return { success: false, error: "Booking not found" };
    return { success: true };
  } catch (err) {
    console.error("[db] updateBookingPayment failed:", err.message);
    return { success: false, error: err.message };
  }
}

// ─── Packing ────────────────────────────────────────────────────────────────
export async function appendPacking({
  bookingId,
  packerId,
  packerName,
  status,
  notes = "",
  paymentStatus = "",
}) {
  try {
    await getDb().collection("packing").insertOne({
      bookingId: String(bookingId || ""),
      packerId: packerId || "",
      packerName: packerName || "",
      status: status || "",
      notes: notes || "",
      paymentStatus: paymentStatus || "",
      createdAt: new Date(),
    });
    return { success: true };
  } catch (err) {
    console.error("[db] appendPacking failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Returns packing log entries (newest first), optionally for one booking. */
export async function getPacking(bookingId = "") {
  try {
    const query = bookingId ? { bookingId: String(bookingId) } : {};
    const docs = await getDb()
      .collection("packing")
      .find(query, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
    const packing = docs.map((doc) => ({
      bookingId: doc.bookingId || "",
      packerId: doc.packerId || "",
      packerName: doc.packerName || "",
      status: doc.status || "",
      notes: doc.notes || "",
      paymentStatus: doc.paymentStatus || "",
      timestamp: doc.createdAt ? doc.createdAt.toISOString() : "",
    }));
    return { success: true, packing };
  } catch (err) {
    console.error("[db] getPacking failed:", err.message);
    return { success: false, error: err.message };
  }
}

// ─── Users (packers) ─────────────────────────────────────────────────────────
export async function appendUser({
  packerId,
  name,
  email = "",
  mobile = "",
  passcodeHash,
  action = "registered",
}) {
  try {
    await getDb().collection("users").insertOne({
      packerId: packerId || "",
      name: name || "",
      email: email || "",
      mobile: mobile || "",
      passcodeHash: passcodeHash || "",
      action,
      createdAt: new Date(),
    });
    return { success: true };
  } catch (err) {
    if (err.code === 11000) {
      return { success: false, error: "That Packer ID is already registered" };
    }
    console.error("[db] appendUser failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Returns every packer account, newest first. Passcode hashes are excluded. */
export async function getUsers() {
  try {
    const docs = await getDb()
      .collection("users")
      .find({}, { projection: { _id: 0, passcodeHash: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
    const users = docs.map((doc) => ({
      packerId: doc.packerId || "",
      name: doc.name || "",
      email: doc.email || "",
      mobile: doc.mobile || "",
      action: doc.action || "registered",
      timestamp: doc.createdAt ? doc.createdAt.toISOString() : "",
    }));
    return { success: true, users };
  } catch (err) {
    console.error("[db] getUsers failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Deletes a packer account. */
export async function deleteUser(packerId) {
  try {
    const result = await getDb().collection("users").deleteOne({ packerId: String(packerId) });
    if (result.deletedCount === 0) return { success: false, error: "Packer not found" };
    return { success: true };
  } catch (err) {
    console.error("[db] deleteUser failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Updates a packer's name and (optionally) passcode hash. */
export async function updateUser(packerId, fields) {
  try {
    const set = {};
    if ("name" in fields) set.name = fields.name || "";
    if ("email" in fields) set.email = fields.email || "";
    if ("mobile" in fields) set.mobile = fields.mobile || "";
    if ("passcodeHash" in fields && fields.passcodeHash) set.passcodeHash = fields.passcodeHash;
    const result = await getDb().collection("users").updateOne({ packerId: String(packerId) }, { $set: set });
    if (result.matchedCount === 0) return { success: false, error: "Packer not found" };
    return { success: true };
  } catch (err) {
    console.error("[db] updateUser failed:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Returns the packer account for a packer ID (case-insensitive), or null.
 * Passcode hashes never leave the server.
 */
export async function findUserByPackerId(packerId) {
  try {
    const normalizedId = String(packerId || "").trim();
    const doc = await getDb().collection("users").findOne({
      packerId: { $regex: `^${escapeRegex(normalizedId)}$`, $options: "i" },
    });
    if (!doc) return { success: true, user: null };
    return {
      success: true,
      user: {
        packerId: doc.packerId,
        name: doc.name,
        email: doc.email || "",
        mobile: doc.mobile || "",
        passcodeHash: doc.passcodeHash,
        action: doc.action,
      },
    };
  } catch (err) {
    console.error("[db] findUserByPackerId failed:", err.message);
    return { success: false, error: err.message };
  }
}

// ─── Admins (login by email) ─────────────────────────────────────────────────
export async function appendAdmin({ email, name, mobile = "", passcodeHash }) {
  try {
    await getDb().collection("admins").insertOne({
      email: String(email || "").toLowerCase(),
      name: name || "",
      mobile: mobile || "",
      passcodeHash: passcodeHash || "",
      seed: false,
      createdAt: new Date(),
    });
    return { success: true };
  } catch (err) {
    if (err.code === 11000) {
      return { success: false, error: "That email is already registered" };
    }
    console.error("[db] appendAdmin failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Returns the admin for an email (case-insensitive), or null. Hash stays server-side. */
export async function findAdminByEmail(email) {
  try {
    const normalized = String(email || "").trim();
    const doc = await getDb().collection("admins").findOne({
      email: { $regex: `^${escapeRegex(normalized)}$`, $options: "i" },
    });
    if (!doc) return { success: true, admin: null };
    return { success: true, admin: { email: doc.email, name: doc.name, mobile: doc.mobile || "", passcodeHash: doc.passcodeHash } };
  } catch (err) {
    console.error("[db] findAdminByEmail failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Returns every admin account, newest first. Passcode hashes are excluded. */
export async function getAdmins() {
  try {
    const docs = await getDb()
      .collection("admins")
      .find({}, { projection: { _id: 0, passcodeHash: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
    const admins = docs.map((doc) => ({
      email: doc.email || "",
      name: doc.name || "",
      mobile: doc.mobile || "",
      seed: doc.seed === true,
      timestamp: doc.createdAt ? doc.createdAt.toISOString() : "",
    }));
    return { success: true, admins };
  } catch (err) {
    console.error("[db] getAdmins failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Deletes an admin (by email) — refuses to remove the last remaining account. */
export async function deleteAdmin(email) {
  try {
    const count = await getDb().collection("admins").countDocuments();
    if (count <= 1) return { success: false, error: "Cannot delete the last administrator", locked: true };
    const result = await getDb().collection("admins").deleteOne({ email: String(email).toLowerCase() });
    if (result.deletedCount === 0) return { success: false, error: "Admin not found" };
    return { success: true };
  } catch (err) {
    console.error("[db] deleteAdmin failed:", err.message);
    return { success: false, error: err.message };
  }
}

/** Updates an admin's name/mobile and (optionally) passcode hash, keyed by email. */
export async function updateAdmin(email, fields) {
  try {
    const set = {};
    if ("name" in fields) set.name = fields.name || "";
    if ("mobile" in fields) set.mobile = fields.mobile || "";
    if ("passcodeHash" in fields && fields.passcodeHash) set.passcodeHash = fields.passcodeHash;
    const result = await getDb().collection("admins").updateOne({ email: String(email).toLowerCase() }, { $set: set });
    if (result.matchedCount === 0) return { success: false, error: "Admin not found" };
    return { success: true };
  } catch (err) {
    console.error("[db] updateAdmin failed:", err.message);
    return { success: false, error: err.message };
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
