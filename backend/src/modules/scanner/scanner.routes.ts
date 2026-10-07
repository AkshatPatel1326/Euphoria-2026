import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware";
import { Role } from "../../../generated/prisma/client";
import {
  getScannerConfigHandler,
  scanPassEntryHandler,
  getRecentPassEntriesHandler,
  scannerHeartbeatHandler,
  scannerLogoutHandler,
  requireActiveScannerSession,
  scanEventTicketScannerHandler,
  getEventScannerStatsHandler,
} from "./scanner.controller";
import { scannerLoginHandler } from "../auth/auth.controller";
import { authLimiter } from "../../middleware/rateLimiter";

const router = Router();

/**
 * @route   POST /api/scanner/login
 * @desc    Dedicated Scanner/Volunteer login (Accepts ONLY ENTRY_OPERATOR)
 * @access  Public
 */
router.post("/login", authLimiter, scannerLoginHandler);

// Strictly guard all protected scanner endpoints:
// ONLY accessible to authenticated ENTRY_OPERATOR accounts.
// ADMIN, PARTICIPANT, and unauthenticated users receive 401 or 403 Forbidden.
router.use(requireAuth);
router.use(requireRole(Role.ENTRY_OPERATOR));

/**
 * @route   POST /api/scanner/logout
 * @desc    Explicitly release active scanner session on device logout
 * @access  ENTRY_OPERATOR ONLY
 */
router.post("/logout", scannerLogoutHandler);

/**
 * @route   POST /api/scanner/heartbeat
 * @desc    Extends active session lease for current device
 * @access  ENTRY_OPERATOR ONLY
 */
router.post("/heartbeat", scannerHeartbeatHandler);

// Enforce active session lease on all operational scanner endpoints:
router.use(requireActiveScannerSession);

/**
 * @route   GET /api/scanner/config
 * @desc    Scanner configuration, active festival days, gates
 * @access  ENTRY_OPERATOR ONLY
 */
router.get("/config", getScannerConfigHandler);

/**
 * @route   POST /api/scanner/scan
 * @desc    Validate QR code or Ticket Number and atomically record entry
 * @access  ENTRY_OPERATOR ONLY
 */
router.post("/scan", scanPassEntryHandler);

/**
 * @route   GET /api/scanner/recent-entries
 * @desc    Fetch recent entries across gates for the active day
 * @access  ENTRY_OPERATOR ONLY
 */
router.get("/recent-entries", getRecentPassEntriesHandler);

/**
 * @route   POST /api/scanner/event/scan
 * @desc    Validate Event QR code or Registration Number (Standup & Magic Show)
 * @access  ENTRY_OPERATOR ONLY
 */
router.post("/event/scan", scanEventTicketScannerHandler);

/**
 * @route   GET /api/scanner/event/stats
 * @desc    Fetch event scanner gate stats
 * @access  ENTRY_OPERATOR ONLY
 */
router.get("/event/stats", getEventScannerStatsHandler);

export default router;
