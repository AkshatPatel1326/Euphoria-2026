import { Router } from "express";
import {
  getOverviewStatsHandler,
  getRegistrationsHandler,
  exportRegistrationsHandler,
  deleteRegistrationHandler,
  getPassPurchasesHandler,
  exportPassPurchasesHandler,
  getPassPurchaseByIdHandler,
  updatePassPurchaseStatusHandler,
  getBulkDiscountRuleHandler,
  updateBulkDiscountRuleHandler,
  deletePassPurchaseHandler,
  updateEventPriceHandler,
  updatePassPriceHandler,
  getPassHolderQrHandler,
  sendPassHolderQrHandler,
  simulateSendPassHolderQrHandler,
  sendOrderAllQrHandler,
  simulateSendOrderAllQrHandler,
  getScannerConfigHandler,
  scanPassEntryHandler,
  getRecentPassEntriesHandler,
  listOperatorsHandler,
  createOperatorHandler,
  getPassEntriesHandler,
  getPassHoldersHandler,
  bulkSendPassHoldersQrHandler,
  sendAllEligiblePassHoldersQrHandler,
  validateSponsoredPassExcelHandler,
  issueSponsoredPassesHandler,
  getSponsoredPassesHandler,
  createSponsoredPassJobHandler,
  startSponsoredPassJobHandler,
  getSponsoredPassJobHandler,
  getSponsoredPassJobItemsHandler,
  resumeSponsoredPassJobHandler,
  cancelSponsoredPassJobHandler,
  retrySponsoredPassJobEmailsHandler,
  exportSponsoredPassJobFailuresHandler,
  listSponsoredPassJobsHandler,
  validateManualPassHandler,
  issueManualPassHandler,
  getManualPassesHandler,
  recoverPassByOrderIdHandler,
  getEventRegistrationsForQrHandler,
  getEventRegistrationQrHandler,
  sendEventRegistrationQrHandler,
  bulkSendEventQrHandler,
  backfillEventQrHandler,
  scanEventTicketAdminHandler,
  getEventScannerStatsAdminHandler,
} from "./admin.controller";
import {
  getAdminAnnouncementsHandler,
  createAnnouncementHandler,
  updateAnnouncementHandler,
  togglePublishAnnouncementHandler,
  togglePinAnnouncementHandler,
  deleteAnnouncementHandler,
} from "../announcements/announcement.controller";
import {
  getAllSponsorsAdminHandler,
  createSponsorAdminHandler,
  updateSponsorAdminHandler,
  toggleSponsorActiveAdminHandler,
  deleteSponsorAdminHandler,
} from "../catalog/sponsor.controller";
import { resendRegistrationConfirmationHandler } from "../registrations/registration.controller";
import { requireAuth, requireRole } from "../../middleware/authMiddleware";
import { Role } from "../../../generated/prisma/client";

const router = Router();

// All admin routes require authentication
router.use(requireAuth);

/**
 * @route   GET /api/admin/overview
 * @desc    Overview dashboard metrics & recent activity
 * @access  Admin or Organizer (Organizer scoped to their events)
 */
router.get(
  "/overview",
  requireRole(Role.ADMIN, Role.ORGANIZER),
  getOverviewStatsHandler
);

/**
 * @route   GET /api/admin/registrations
 * @desc    Paginated, filtered list of event registrations
 * @access  Admin or Organizer (Organizer scoped to their events)
 */
router.get(
  "/registrations",
  requireRole(Role.ADMIN, Role.ORGANIZER),
  getRegistrationsHandler
);

/**
 * @route   GET /api/admin/registrations/export
 * @desc    Export complete filtered registration dataset for CSV export
 * @access  Admin or Organizer (Organizer scoped to their events)
 */
router.get(
  "/registrations/export",
  requireRole(Role.ADMIN, Role.ORGANIZER),
  exportRegistrationsHandler
);

/**
 * @route   DELETE /api/admin/registrations/:id
 * @desc    Permanently delete a cancelled/rejected registration
 * @access  Admin ONLY
 */
router.delete(
  "/registrations/:id",
  requireRole(Role.ADMIN),
  deleteRegistrationHandler
);

/**
 * @route   POST /api/admin/registrations/:id/resend-confirmation
 * @desc    Resend event registration confirmation email
 * @access  Admin or assigned Organizer
 */
router.post(
  "/registrations/:id/resend-confirmation",
  requireRole(Role.ADMIN, Role.ORGANIZER),
  resendRegistrationConfirmationHandler
);

/**
 * @route   GET /api/admin/pass-purchases
 * @desc    Paginated, filtered list of festival pass purchases
 * @access  Admin ONLY
 */
router.get(
  "/pass-purchases",
  requireRole(Role.ADMIN),
  getPassPurchasesHandler
);

/**
 * @route   GET /api/admin/pass-purchases/export
 * @desc    Export complete filtered pass purchases dataset for CSV export
 * @access  Admin ONLY
 */
router.get(
  "/pass-purchases/export",
  requireRole(Role.ADMIN),
  exportPassPurchasesHandler
);

/**
 * @route   GET /api/admin/pass-purchases/:id
 * @desc    Get single festival pass purchase details
 * @access  Admin ONLY
 */
router.get(
  "/pass-purchases/:id",
  requireRole(Role.ADMIN),
  getPassPurchaseByIdHandler
);

/**
 * @route   PATCH /api/admin/pass-purchases/:id/status
 * @desc    Update pass purchase status (Confirm, Cancel, Reject)
 * @access  Admin ONLY
 */
router.patch(
  "/pass-purchases/:id/status",
  requireRole(Role.ADMIN),
  updatePassPurchaseStatusHandler
);

/**
 * @route   DELETE /api/admin/pass-purchases/:id
 * @desc    Permanently delete a cancelled/rejected pass purchase
 * @access  Admin ONLY
 */
router.delete(
  "/pass-purchases/:id",
  requireRole(Role.ADMIN),
  deletePassPurchaseHandler
);

/**
 * @route   GET /api/admin/passes/discount-rule
 * @desc    Get active festival pass bulk discount configuration
 * @access  Admin ONLY
 */
router.get(
  "/passes/discount-rule",
  requireRole(Role.ADMIN),
  getBulkDiscountRuleHandler
);

/**
 * @route   PUT /api/admin/passes/discount-rule
 * @desc    Update or activate festival pass bulk discount configuration
 * @access  Admin ONLY
 */
router.put(
  "/passes/discount-rule",
  requireRole(Role.ADMIN),
  updateBulkDiscountRuleHandler
);


/**
 * @route   GET /api/admin/pass-holders
 * @desc    Paginated, searchable, filtered list of pass holders for QR delivery management
 * @access  Admin ONLY
 */
router.get(
  "/pass-holders",
  requireRole(Role.ADMIN),
  getPassHoldersHandler
);

/**
 * @route   POST /api/admin/pass-holders/bulk-send-qr
 * @desc    Bulk deliver QR emails to selected pass holders
 * @access  Admin ONLY
 */
router.post(
  "/pass-holders/bulk-send-qr",
  requireRole(Role.ADMIN),
  bulkSendPassHoldersQrHandler
);

/**
 * @route   POST /api/admin/pass-holders/send-all-eligible-qr
 * @desc    Bulk deliver QR emails to all eligible confirmed pass holders
 * @access  Admin ONLY
 */
router.post(
  "/pass-holders/send-all-eligible-qr",
  requireRole(Role.ADMIN),
  sendAllEligiblePassHoldersQrHandler
);

/**
 * @route   GET /api/admin/pass-holders/:holderId/qr
 * @desc    Get rendered QR for a confirmed pass holder
 * @access  Admin ONLY
 */
router.get(
  "/pass-holders/:holderId/qr",
  requireRole(Role.ADMIN),
  getPassHolderQrHandler
);

/**
 * @route   POST /api/admin/pass-holders/:holderId/send-qr
 * @desc    Simulate sending QR to an individual pass holder (Development preview - No email sent)
 * @access  Admin ONLY
 */
router.post(
  "/pass-holders/:holderId/send-qr",
  requireRole(Role.ADMIN),
  simulateSendPassHolderQrHandler
);

/**
 * @route   POST /api/admin/pass-purchases/:id/send-all-qr
 * @desc    Simulate bulk sending QR to all holders of an order (Development preview - No email sent)
 * @access  Admin ONLY
 */
router.post(
  "/pass-purchases/:id/send-all-qr",
  requireRole(Role.ADMIN),
  simulateSendOrderAllQrHandler
);

/**
 * @route   GET /api/admin/pass-qr/recover
 * @desc    Recover and look up existing confirmed pass by Order ID
 * @access  Admin ONLY
 */
router.get(
  "/pass-qr/recover",
  requireRole(Role.ADMIN),
  recoverPassByOrderIdHandler
);

/**
 * ─────────────────────────────────────────────────────────────
 * FESTIVAL PASS SCANNER & ENTRY VALIDATION (Admin ONLY)
 * ─────────────────────────────────────────────────────────────
 */

/**
 * @route   GET /api/admin/passes/scanner-config
 * @desc    Get active festival days, current day, suggested gates, and statistics
 * @access  Admin ONLY
 */
router.get(
  "/passes/scanner-config",
  requireRole(Role.ADMIN),
  getScannerConfigHandler
);

/**
 * @route   POST /api/admin/passes/scan-entry
 * @desc    Validate and record festival pass entry (via QR token or Ticket Number)
 * @access  Admin ONLY
 */
router.post(
  "/passes/scan-entry",
  requireRole(Role.ADMIN),
  scanPassEntryHandler
);

/**
 * @route   GET /api/admin/passes/recent-entries
 * @desc    Get recent live entries for monitoring
 * @access  Admin ONLY
 */
router.get(
  "/passes/recent-entries",
  requireRole(Role.ADMIN),
  getRecentPassEntriesHandler
);

/**
 * @route   PATCH /api/admin/events/:id/price
 * @desc    Update fee for an event
 * @access  Admin ONLY
 */
router.patch(
  "/events/:id/price",
  requireRole(Role.ADMIN),
  updateEventPriceHandler
);

/**
 * @route   PATCH /api/admin/passes/:id/price
 * @desc    Update price for a festival pass
 * @access  Admin ONLY
 */
router.patch(
  "/passes/:id/price",
  requireRole(Role.ADMIN),
  updatePassPriceHandler
);

/**
 * ─────────────────────────────────────────────────────────────
 * ANNOUNCEMENTS & DYNAMIC UPDATES (Strictly Admin ONLY)
 * ─────────────────────────────────────────────────────────────
 */

/**
 * @route   GET /api/admin/announcements
 * @desc    Get all announcements
 * @access  Admin ONLY
 */
router.get(
  "/announcements",
  requireRole(Role.ADMIN),
  getAdminAnnouncementsHandler
);

/**
 * @route   POST /api/admin/announcements
 * @desc    Create an announcement
 * @access  Admin ONLY
 */
router.post(
  "/announcements",
  requireRole(Role.ADMIN),
  createAnnouncementHandler
);

/**
 * @route   PUT /api/admin/announcements/:id
 * @desc    Update an announcement
 * @access  Admin ONLY
 */
router.put(
  "/announcements/:id",
  requireRole(Role.ADMIN),
  updateAnnouncementHandler
);

/**
 * @route   PATCH /api/admin/announcements/:id/publish
 * @desc    Toggle publish status
 * @access  Admin ONLY
 */
router.patch(
  "/announcements/:id/publish",
  requireRole(Role.ADMIN),
  togglePublishAnnouncementHandler
);

/**
 * @route   PATCH /api/admin/announcements/:id/pin
 * @desc    Toggle pin status
 * @access  Admin ONLY
 */
router.patch(
  "/announcements/:id/pin",
  requireRole(Role.ADMIN),
  togglePinAnnouncementHandler
);

/**
 * @route   DELETE /api/admin/announcements/:id
 * @desc    Delete an announcement
 * @access  Admin ONLY
 */
router.delete(
  "/announcements/:id",
  requireRole(Role.ADMIN),
  deleteAnnouncementHandler
);

/**
 * @route   GET /api/admin/operators
 * @desc    List all ENTRY_OPERATOR volunteer accounts
 * @access  Admin ONLY
 */
router.get(
  "/operators",
  requireRole(Role.ADMIN),
  listOperatorsHandler
);

/**
 * @route   POST /api/admin/operators
 * @desc    Create a new ENTRY_OPERATOR volunteer account
 * @access  Admin ONLY
 */
router.post(
  "/operators",
  requireRole(Role.ADMIN),
  createOperatorHandler
);

/**
 * @route   GET /api/admin/pass-entries
 * @desc    Paginated, filtered list of all festival pass entries for Admin Monitoring
 * @access  Admin ONLY
 */
router.get(
  "/pass-entries",
  requireRole(Role.ADMIN),
  getPassEntriesHandler
);

/**
 * @route   POST /api/admin/sponsored-passes/validate
 * @desc    Validate Excel file/rows for sponsored/barter passes
 * @access  Admin ONLY
 */
router.post(
  "/sponsored-passes/validate",
  requireRole(Role.ADMIN),
  validateSponsoredPassExcelHandler
);

/**
 * @route   POST /api/admin/sponsored-passes/issue
 * @desc    Issue confirmed sponsored/barter passes
 * @access  Admin ONLY
 */
router.post(
  "/sponsored-passes/issue",
  requireRole(Role.ADMIN),
  issueSponsoredPassesHandler
);

/**
 * @route   GET /api/admin/sponsored-passes
 * @desc    List all issued sponsored/barter passes
 * @access  Admin ONLY
 */
router.get(
  "/sponsored-passes",
  requireRole(Role.ADMIN),
  getSponsoredPassesHandler
);

/**
 * Durable Sponsored Pass Bulk Processing Jobs
 */
router.post(
  "/sponsored-passes/jobs/create",
  requireRole(Role.ADMIN),
  createSponsoredPassJobHandler
);

router.post(
  "/sponsored-passes/jobs/:id/start",
  requireRole(Role.ADMIN),
  startSponsoredPassJobHandler
);

router.get(
  "/sponsored-passes/jobs/:id",
  requireRole(Role.ADMIN),
  getSponsoredPassJobHandler
);

router.get(
  "/sponsored-passes/jobs/:id/items",
  requireRole(Role.ADMIN),
  getSponsoredPassJobItemsHandler
);

router.post(
  "/sponsored-passes/jobs/:id/resume",
  requireRole(Role.ADMIN),
  resumeSponsoredPassJobHandler
);

router.post(
  "/sponsored-passes/jobs/:id/cancel",
  requireRole(Role.ADMIN),
  cancelSponsoredPassJobHandler
);

router.post(
  "/sponsored-passes/jobs/:id/retry-emails",
  requireRole(Role.ADMIN),
  retrySponsoredPassJobEmailsHandler
);

router.get(
  "/sponsored-passes/jobs/:id/export-failures",
  requireRole(Role.ADMIN),
  exportSponsoredPassJobFailuresHandler
);

router.get(
  "/sponsored-passes/jobs",
  requireRole(Role.ADMIN),
  listSponsoredPassJobsHandler
);

/**
 * @route   POST /api/admin/manual-passes/validate
 * @desc    Validate manual individual pass recipient data before issuance
 * @access  Admin ONLY
 */
router.post(
  "/manual-passes/validate",
  requireRole(Role.ADMIN),
  validateManualPassHandler
);

/**
 * @route   POST /api/admin/manual-passes/issue
 * @desc    Issue confirmed manual individual festival pass
 * @access  Admin ONLY
 */
router.post(
  "/manual-passes/issue",
  requireRole(Role.ADMIN),
  issueManualPassHandler
);

/**
 * @route   GET /api/admin/manual-passes
 * @desc    List all issued manual individual festival passes
 * @access  Admin ONLY
 */
router.get(
  "/manual-passes",
  requireRole(Role.ADMIN),
  getManualPassesHandler
);

/**
 * ─────────────────────────────────────────────────────────────
 * SPONSOR MANAGEMENT (ADMIN ONLY)
 * ─────────────────────────────────────────────────────────────
 */

/**
 * @route   GET /api/admin/sponsors
 * @desc    List all sponsors (active and inactive) with display order
 * @access  Admin ONLY
 */
router.get(
  "/sponsors",
  requireRole(Role.ADMIN),
  getAllSponsorsAdminHandler
);

/**
 * @route   POST /api/admin/sponsors
 * @desc    Create a new sponsor
 * @access  Admin ONLY
 */
router.post(
  "/sponsors",
  requireRole(Role.ADMIN),
  createSponsorAdminHandler
);

/**
 * @route   PUT /api/admin/sponsors/:id
 * @desc    Update an existing sponsor
 * @access  Admin ONLY
 */
router.put(
  "/sponsors/:id",
  requireRole(Role.ADMIN),
  updateSponsorAdminHandler
);

/**
 * @route   PATCH /api/admin/sponsors/:id/toggle-active
 * @desc    Toggle sponsor active/inactive status
 * @access  Admin ONLY
 */
router.patch(
  "/sponsors/:id/toggle-active",
  requireRole(Role.ADMIN),
  toggleSponsorActiveAdminHandler
);

/**
 * @route   DELETE /api/admin/sponsors/:id
 * @desc    Delete a sponsor
 * @access  Admin ONLY
 */
router.delete(
  "/sponsors/:id",
  requireRole(Role.ADMIN),
  deleteSponsorAdminHandler
);

/* ═══════════════════════════════════════════════════════════════
   EVENT QR DELIVERY & ENTRY ENDPOINTS (Standup & Magic Show)
   ═══════════════════════════════════════════════════════════════ */

/**
 * @route   GET /api/admin/event-qr/registrations
 * @desc    Search and list registrations for Standup Comedy & Magic Show
 * @access  Admin or Organizer
 */
router.get(
  "/event-qr/registrations",
  requireRole(Role.ADMIN, Role.ORGANIZER),
  getEventRegistrationsForQrHandler
);

/**
 * @route   GET /api/admin/event-qr/:registrationId/qr
 * @desc    Get rendered QR code data and buffer for an event registration
 * @access  Admin or Organizer
 */
router.get(
  "/event-qr/:registrationId/qr",
  requireRole(Role.ADMIN, Role.ORGANIZER),
  getEventRegistrationQrHandler
);

/**
 * @route   POST /api/admin/event-qr/:registrationId/send
 * @desc    Dispatch individual event QR email
 * @access  Admin ONLY
 */
router.post(
  "/event-qr/:registrationId/send",
  requireRole(Role.ADMIN),
  sendEventRegistrationQrHandler
);

/**
 * @route   POST /api/admin/event-qr/bulk-send
 * @desc    Bulk dispatch event QR emails (Standup, Magic, or both)
 * @access  Admin ONLY
 */
router.post(
  "/event-qr/bulk-send",
  requireRole(Role.ADMIN),
  bulkSendEventQrHandler
);

/**
 * @route   POST /api/admin/event-qr/backfill
 * @desc    Idempotent backfill of QR tokens for existing registrations
 * @access  Admin ONLY
 */
router.post(
  "/event-qr/backfill",
  requireRole(Role.ADMIN),
  backfillEventQrHandler
);

/**
 * @route   POST /api/admin/event-scanner/scan
 * @desc    Admin Event Ticket Scanner endpoint
 * @access  Admin or Organizer
 */
router.post(
  "/event-scanner/scan",
  requireRole(Role.ADMIN, Role.ORGANIZER),
  scanEventTicketAdminHandler
);

/**
 * @route   GET /api/admin/event-scanner/stats
 * @desc    Admin Event Scanner gate entry stats
 * @access  Admin or Organizer
 */
router.get(
  "/event-scanner/stats",
  requireRole(Role.ADMIN, Role.ORGANIZER),
  getEventScannerStatsAdminHandler
);

export default router;
