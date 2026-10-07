import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../../types";
import { PassEntryService } from "../passes/pass-entry.service";
import { prisma } from "../../lib/prisma";
import { ScannerSessionService } from "./scanner-session.service";

/**
 * GET /api/scanner/config
 * Returns active festival days, scanner defaults, and gates.
 * Accessible to ENTRY_OPERATOR and ADMIN.
 */
export const getScannerConfigHandler = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const config = await PassEntryService.getScannerConfig();
    const effectiveScannerId = req.scannerId || req.user?.scannerId || "SCANNER-01";

    res.status(200).json({
      status: "success",
      data: {
        ...config,
        scannerId: effectiveScannerId,
        operator: req.user
          ? {
              id: req.user.id,
              email: req.user.email,
              role: req.user.role,
              scannerId: effectiveScannerId,
            }
          : null,
      },
    });
  } catch (err: any) {
    res.status(500).json({
      status: "error",
      message: err.message || "Failed to load scanner configuration",
    });
  }
};

/**
 * POST /api/scanner/scan
 * Validates QR code or manual Ticket Number and atomically records gate entry.
 * Accessible to ENTRY_OPERATOR and ADMIN.
 */
export const scanPassEntryHandler = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { tokenOrTicket, day, gate } = req.body;

    if (!tokenOrTicket || typeof tokenOrTicket !== "string" || !tokenOrTicket.trim()) {
      res.status(400).json({
        status: "fail",
        message: "tokenOrTicket (QR token or Ticket Number) is required",
      });
      return;
    }

    // Determine authoritative scanner identity (e.g. "SCANNER-01", "SCANNER-02")
    const effectiveScannerId =
      req.scannerId || req.user?.scannerId || "SCANNER";

    const scannerUser = {
      id: effectiveScannerId, // Recorded in PassEntry.scannerId
      name: effectiveScannerId, // Recorded in PassEntry.scannedBy
      email: req.user?.email || "unknown@euphoria.test",
      role: req.user?.role || "ENTRY_OPERATOR",
    };

    const simulatedDate =
      process.env.NODE_ENV !== "production" && req.body.simulatedDate
        ? req.body.simulatedDate
        : undefined;

    const result = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: tokenOrTicket.trim(),
      day: typeof day === "number" ? day : undefined,
      gate: typeof gate === "string" ? gate.trim() : undefined,
      simulatedDate,
      scannerUser,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (err: any) {
    res.status(500).json({
      status: "error",
      message: err.message || "Failed to validate pass entry",
    });
  }
};

/**
 * POST /api/scanner/heartbeat
 * Periodic heartbeat to renew the active scanner lease on this device.
 */
export const scannerHeartbeatHandler = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    if (!req.user?.id || !req.user?.sessionToken) {
      res.status(401).json({
        status: "fail",
        message: "Active scanner session required",
      });
      return;
    }

    const result = await ScannerSessionService.heartbeatScannerSession(
      req.user.id,
      req.user.sessionToken
    );

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (err: any) {
    const statusCode = err.statusCode || 401;
    res.status(statusCode).json({
      status: "fail",
      message: err.message || "Scanner session has expired or is active on another device.",
    });
  }
};

/**
 * POST /api/scanner/logout
 * Explicit logout releasing the active session lease immediately.
 */
export const scannerLogoutHandler = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    if (req.user?.id) {
      await ScannerSessionService.releaseScannerSession(
        req.user.id,
        req.user.sessionToken
      );
    }

    res.status(200).json({
      status: "success",
      message: "Scanner session released successfully",
    });
  } catch (err: any) {
    res.status(500).json({
      status: "error",
      message: err.message || "Failed to release scanner session",
    });
  }
};

/**
 * Middleware ensuring current caller holds an active, unexpired session lease.
 */
export const requireActiveScannerSession = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user?.id) {
      res.status(401).json({
        status: "fail",
        message: "Authentication required",
      });
      return;
    }

    // If caller has a sessionToken, validate lease against database
    if (req.user.sessionToken) {
      const { isValid, scannerId } =
        await ScannerSessionService.validateActiveSession(
          req.user.id,
          req.user.sessionToken
        );

      if (!isValid) {
        res.status(401).json({
          status: "fail",
          message: "Scanner session has expired or is active on another device.",
        });
        return;
      }

      req.scannerId = scannerId;
    } else if (req.user.scannerId) {
      req.scannerId = req.user.scannerId;
    }

    next();
  } catch (err: any) {
    res.status(500).json({
      status: "error",
      message: err.message || "Failed to validate scanner session",
    });
  }
};

/**
 * GET /api/scanner/recent-entries
 * Live gate entries feed.
 * Accessible to ENTRY_OPERATOR and ADMIN.
 */
export const getRecentPassEntriesHandler = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const day = req.query.day ? parseInt(req.query.day as string, 10) : undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 25;

    const entries = await PassEntryService.getRecentEntries(day, limit);

    res.status(200).json({
      status: "success",
      data: {
        entries,
      },
    });
  } catch (err: any) {
    res.status(500).json({
      status: "error",
      message: err.message || "Failed to fetch recent entries",
    });
  }
};

/**
 * POST /api/scanner/event/scan
 * Validates event ticket and atomically records entry for Standup/Magic Show
 */
export const scanEventTicketScannerHandler = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { tokenOrTicket, eventId, gate } = req.body || {};

    if (!tokenOrTicket || typeof tokenOrTicket !== "string" || !tokenOrTicket.trim()) {
      res.status(400).json({
        status: "fail",
        message: "tokenOrTicket is required",
      });
      return;
    }

    if (!eventId || typeof eventId !== "string" || !eventId.trim()) {
      res.status(400).json({
        status: "fail",
        message: "eventId is required",
      });
      return;
    }

    const effectiveScannerId =
      req.scannerId || req.user?.scannerId || "SCANNER";

    const scannerUser = {
      id: effectiveScannerId,
      name: effectiveScannerId,
      email: req.user?.email || "scanner@euphoria.test",
      role: req.user?.role || "ENTRY_OPERATOR" as any,
    };

    const { EventEntryService } = await import("../events/event-entry.service");
    const result = await EventEntryService.validateAndRecordEntry({
      tokenOrTicket: tokenOrTicket.trim(),
      eventId: eventId.trim(),
      gate: typeof gate === "string" ? gate.trim() : undefined,
      scannerUser,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (err: any) {
    res.status(500).json({
      status: "error",
      message: err.message || "Failed to validate event ticket",
    });
  }
};

/**
 * GET /api/scanner/event/stats
 * Event gate scanner stats
 */
export const getEventScannerStatsHandler = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const eventId = String(req.query.eventId || "").trim();
    if (!eventId) {
      res.status(400).json({
        status: "fail",
        message: "eventId query parameter is required",
      });
      return;
    }

    const { EventEntryService } = await import("../events/event-entry.service");
    const stats = await EventEntryService.getEventScannerStats(eventId);

    res.status(200).json({
      status: "success",
      data: stats,
    });
  } catch (err: any) {
    res.status(500).json({
      status: "error",
      message: err.message || "Failed to get event scanner stats",
    });
  }
};

