import { Router } from "express";
import { appendPacking, getBookings, updateBookingStatus, updateBookingPayment, getPacking } from "../db.js";

const router = Router();

router.get("/", async (req, res) => {
  const bookingId = String(req.query.bookingId || "").trim();
  const result = await getPacking(bookingId);
  if (!result.success) return res.status(503).json({ errors: result.error });
  res.json({ packing: result.packing });
});

router.post("/", async (req, res) => {
  const body = req.body || {};
  const bookingId = String(body.bookingId || "").trim();
  const packerId = String(body.packerId || "").trim();
  const packerName = String(body.packerName || "").trim();
  const status = String(body.status || "").trim();
  const paymentStatus = String(body.paymentStatus || "").trim();
  if (!bookingId || !packerId || !packerName || !status) {
    return res.status(400).json({ errors: "Booking, packer, and status are required" });
  }
  if (!["Packing", "Packed", "Dispatched"].includes(status)) {
    return res.status(400).json({ errors: "Invalid packing status" });
  }
  if (paymentStatus && !["Paid", "Unpaid"].includes(paymentStatus)) {
    return res.status(400).json({ errors: "Invalid payment status" });
  }

  const bookingResult = await getBookings();
  if (!bookingResult.success) return res.status(503).json({ errors: bookingResult.error });
  if (!bookingResult.bookings.some((item) => item.bookingId === bookingId)) {
    return res.status(404).json({ errors: "Booking not found" });
  }

  const saved = await appendPacking({ bookingId, packerId, packerName, status, notes: String(body.notes || "").trim(), paymentStatus });
  if (!saved.success) return res.status(503).json({ errors: saved.error });
  const updated = await updateBookingStatus(bookingId, status);
  if (!updated.success) {
    return res.status(503).json({ errors: `Packing was logged, but booking status could not be updated: ${updated.error}` });
  }
  if (paymentStatus) {
    const paid = await updateBookingPayment(bookingId, paymentStatus);
    if (!paid.success) {
      return res.status(503).json({ errors: `Packing was logged, but payment status could not be updated: ${paid.error}` });
    }
  }
  res.json({ success: true });
});

export default router;
