import { Router } from "express";
import { appendBooking, getBookings, updateBooking, deleteBooking } from "../db.js";

const router = Router();

router.get("/", async (req, res) => {
  const result = await getBookings();
  if (!result.success) return res.status(503).json({ errors: result.error });
  res.json({ bookings: result.bookings });
});

router.post("/", async (req, res) => {
  const body = req.body || {};
  const customerName = String(body.customerName || "").trim();
  const description = String(body.description || "").trim();
  if (!customerName || !description) {
    return res.status(400).json({ errors: "Customer name and description are required" });
  }

  const booking = {
    bookingId: `BKG-${Date.now().toString(36).toUpperCase()}`,
    customerName,
    email: String(body.email || "").trim(),
    phone: String(body.phone || "").trim(),
    description,
    status: "Booked",
    notes: String(body.notes || "").trim(),
    createdBy: String(body.createdBy || "").trim(),
    paymentType: String(body.paymentType || "").trim(),
    totalAmount: Number(body.totalAmount) || 0,
  };
  const saved = await appendBooking(booking);
  if (!saved.success) return res.status(503).json({ errors: saved.error });
  res.status(201).json({ success: true, booking: { ...booking, timestamp: new Date().toISOString() } });
});

router.put("/:id", async (req, res) => {
  const body = req.body || {};
  const customerName = String(body.customerName || "").trim();
  const description = String(body.description || "").trim();
  if (!customerName || !description) {
    return res.status(400).json({ errors: "Customer name and description are required" });
  }
  const fields = {
    customerName,
    description,
    email: String(body.email || "").trim(),
    phone: String(body.phone || "").trim(),
    notes: String(body.notes || "").trim(),
    paymentType: String(body.paymentType || "").trim(),
    totalAmount: Number(body.totalAmount) || 0,
  };
  const result = await updateBooking(req.params.id, fields);
  if (!result.success) return res.status(result.locked ? 409 : 503).json({ errors: result.error });
  res.json({ success: true });
});

router.delete("/:id", async (req, res) => {
  const result = await deleteBooking(req.params.id);
  if (!result.success) return res.status(result.locked ? 409 : 503).json({ errors: result.error });
  res.json({ success: true });
});

export default router;
