import { Router } from "express";
import type { HealthCheckResponse } from "../types";
import authRoutes from "../modules/auth/auth.routes";
import categoryRoutes from "../modules/catalog/category.routes";
import scheduleRoutes from "../modules/catalog/schedule.routes";
import sponsorRoutes from "../modules/catalog/sponsor.routes";
import eventRoutes from "../modules/events/event.routes";
import passRoutes from "../modules/passes/pass.routes";
import registrationRoutes from "../modules/registrations/registration.routes";
import verificationRoutes from "../modules/verification/verification.routes";
import adminRoutes from "../modules/admin/admin.routes";
import paymentRoutes from "../modules/payments/payment.routes";
import announcementRoutes from "../modules/announcements/announcement.routes";
import scannerRoutes from "../modules/scanner/scanner.routes";
import cronRoutes from "../modules/cron/cron.routes";

const router = Router();

/**
 * Health check endpoint
 * GET /api/health
 */
router.get("/health", (_req, res) => {
  const response: HealthCheckResponse = {
    status: "ok",
    message: "Euphoria Backend API is running successfully",
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV || "development",
  };

  res.status(200).json(response);
});

/**
 * Authentication routes
 * /api/auth
 */
router.use("/auth", authRoutes);

/**
 * Festival Catalog & Discovery routes
 * /api/categories, /api/events, /api/passes, /api/sponsors, /api/schedules
 */
router.use("/categories", categoryRoutes);
router.use("/events", eventRoutes);
router.use("/passes", passRoutes);
router.use("/sponsors", sponsorRoutes);
router.use("/schedules", scheduleRoutes);
router.use("/announcements", announcementRoutes);

/**
 * Registration & Payment simulation routes
 * /api/registrations
 */
router.use("/registrations", registrationRoutes);

/**
 * Verification & OTP routes
 * /api/verification
 */
router.use("/verification", verificationRoutes);

/**
 * Admin Management Portal routes
 * /api/admin
 */
router.use("/admin", adminRoutes);

/**
 * Dedicated Volunteer Entry Scanner Portal routes
 * /api/scanner (strictly ENTRY_OPERATOR & ADMIN)
 */
router.use("/scanner", scannerRoutes);

/**
 * Payment Gateway routes (Easebuzz & Simulation)
 * /api/payments
 */
router.use("/payments", paymentRoutes);

/**
 * Scheduled Cron & Background Worker routes
 * /api/cron
 */
router.use("/cron", cronRoutes);

/**
 * Development-only testing routes (guarded by NODE_ENV !== "production")
 * /api/dev
 */
if (process.env.NODE_ENV !== "production") {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const devRoutes = require("./devRoutes").default;
  router.use("/dev", devRoutes);
}

export default router;

