import { Router } from "express";
import { getActiveSponsorsHandler } from "./sponsor.controller";

const router = Router();

/**
 * @route   GET /api/sponsors
 * @desc    Get all active festival sponsors sorted by displayOrder
 * @access  Public
 */
router.get("/", getActiveSponsorsHandler);

export default router;
