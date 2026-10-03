import type { Response } from "express";
import type { AuthenticatedRequest } from "../../types";
import { PassEntryService } from "../passes/pass-entry.service";
import { prisma } from "../../lib/prisma";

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
    res.status(200).json({
      status: "success",
      data: {
        ...config,
        operator: req.user
          ? {
              id: req.user.id,
              email: req.user.email,
              role: req.user.role,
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

    // Look up current operator name from DB or JWT
    let operatorName = req.user?.email || "Scanner Operator";
    if (req.user?.id) {
      const userRecord = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { name: true, email: true },
      });
      if (userRecord?.name) {
        operatorName = userRecord.name;
      }
    }

    const scannerUser = {
      id: req.user?.id || "unknown",
      name: operatorName,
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
