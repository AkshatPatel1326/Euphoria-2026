import { Router } from "express";
import {
  registerHandler,
  loginHandler,
  adminLoginHandler,
  scannerLoginHandler,
  getMeHandler,
} from "./auth.controller";
import { requireAuth } from "../../middleware/authMiddleware";
import { authLimiter } from "../../middleware/rateLimiter";

const router = Router();

/**
 * @route   POST /api/auth/register
 * @desc    Register a new participant user
 * @access  Public
 */
router.post("/register", authLimiter, registerHandler);

/**
 * @route   POST /api/auth/login
 * @desc    Authenticate user & return JWT token (General / Participant)
 * @access  Public
 */
router.post("/login", authLimiter, loginHandler);

/**
 * @route   POST /api/auth/admin-login
 * @desc    Authenticate strictly ADMIN or ORGANIZER
 * @access  Public
 */
router.post("/admin-login", authLimiter, adminLoginHandler);

/**
 * @route   POST /api/auth/scanner-login
 * @desc    Authenticate strictly ENTRY_OPERATOR
 * @access  Public
 */
router.post("/scanner-login", authLimiter, scannerLoginHandler);

/**
 * @route   GET /api/auth/me
 * @desc    Get current authenticated user profile
 * @access  Private (Bearer Token required)
 */
router.get("/me", requireAuth, getMeHandler);

export default router;
