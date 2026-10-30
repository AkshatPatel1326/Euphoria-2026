import type { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import { SponsoredPassQueueService } from "../passes/sponsored-pass-queue.service";
import jwt from "jsonwebtoken";
import { getJwtSecret } from "../../lib/jwtConfig";

export class CronController {
  /**
   * GET & POST /api/cron/process-email-queue
   *
   * Scheduled cron endpoint compatible with Vercel Cron.
   * Runs independently of any open admin browser tabs.
   *
   * Authentication:
   * 1. Authorization: Bearer <CRON_SECRET> (Standard Vercel Cron header)
   * 2. Authorization: Bearer <ADMIN_JWT> (Manual admin / dev trigger)
   * 3. Allowed in non-production environments
   */
  public static async processEmailQueueHandler(req: Request, res: Response): Promise<void> {
    const authHeader = req.headers.authorization;
    const cronSecret = process.env.CRON_SECRET;

    let isAuthorized = false;

    // 1. Check CRON_SECRET if configured in Vercel environment variables
    if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
      isAuthorized = true;
    }

    // 2. Check if invoked by an authenticated Admin user
    if (!isAuthorized && authHeader?.startsWith("Bearer ")) {
      try {
        const token = authHeader.split(" ")[1];
        const decoded: any = jwt.verify(token, getJwtSecret());
        if (decoded?.role === "ADMIN") {
          isAuthorized = true;
        }
      } catch {
        // invalid token
      }
    }

    // 3. Allow in development or test environment
    if (!isAuthorized && process.env.NODE_ENV !== "production") {
      isAuthorized = true;
    }

    if (!isAuthorized) {
      res.status(401).json({
        status: "fail",
        message: "Unauthorized: Invalid or missing CRON_SECRET or Admin authorization.",
      });
      return;
    }

    const batchLimit = Math.max(1, Math.min(50, parseInt(req.query.limit as string, 10) || 15));

    try {
      // 1. Advance pass issuance for active jobs (created within last 24h, not stale/cancelled)
      // This ensures that even if the admin closes the browser, pass generation finishes automatically
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const staleThreshold = new Date(Date.now() - 15 * 60 * 1000);
      const activeJobs = await prisma.sponsoredPassJob.findMany({
        where: {
          status: { in: ["PENDING", "PROCESSING"] },
          createdAt: { gte: oneDayAgo },
          updatedAt: { gte: staleThreshold },
        },
        select: { id: true, fileName: true },
        take: 3,
      });

      for (const job of activeJobs) {
        await SponsoredPassQueueService.processJobBatches(job.id, {
          maxBatches: 2,
          processEmailsImmediately: false,
        }).catch((err) => {
          console.error(`[CRON: PASS ISSUANCE PUMP ERROR] Job ${job.id}:`, err);
        });
      }

      // 2. Process next batch of queued emails
      const result = await SponsoredPassQueueService.processNextQueuedEmailsBatch(batchLimit);

      res.status(200).json({
        status: "success",
        timestamp: new Date().toISOString(),
        data: {
          activeJobsPumped: activeJobs.length,
          ...result,
        },
      });
    } catch (err: any) {
      console.error("[CRON: PROCESS EMAIL QUEUE ERROR]", err);
      res.status(500).json({
        status: "error",
        message: err.message || "Failed to process email queue",
      });
    }
  }
}
