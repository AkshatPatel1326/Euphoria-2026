import { Router } from "express";
import { CronController } from "./cron.controller";

const router = Router();

/**
 * @route   GET /api/cron/process-email-queue
 * @desc    Vercel Cron endpoint to pump queued QR pass emails in bounded batches
 * @access  Protected by CRON_SECRET or Admin JWT
 */
router.get("/process-email-queue", CronController.processEmailQueueHandler);

/**
 * @route   POST /api/cron/process-email-queue
 * @desc    Alternative POST hook for external schedulers or admin triggers
 * @access  Protected by CRON_SECRET or Admin JWT
 */
router.post("/process-email-queue", CronController.processEmailQueueHandler);

export default router;
