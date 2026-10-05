import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../../lib/prisma";
import { Role } from "../../../generated/prisma/client";
import { HttpError } from "../../lib/errors";

/**
 * Default lease duration for active scanner sessions.
 * Default: 3 minutes (180,000 ms).
 * If a device crashes or drops offline without logging out,
 * the scanner ID automatically becomes available after this lease expires.
 */
export const SCANNER_LEASE_DURATION_MS =
  (parseInt(process.env.SCANNER_LEASE_DURATION_SECONDS || "180", 10) || 180) * 1000;

export const INITIAL_SCANNER_IDS = [
  "SCANNER-01",
  "SCANNER-02",
  "SCANNER-03",
  "SCANNER-04",
  "SCANNER-05",
  "SCANNER-06",
  "SCANNER-07",
  "SCANNER-08",
  "SCANNER-09",
  "SCANNER-10",
] as const;

export type StandardScannerId = (typeof INITIAL_SCANNER_IDS)[number] | string;

export class ScannerSessionService {
  /**
   * Normalizes any scanner identifier format into canonical Scanner ID and Email.
   * Examples:
   * - "SCANNER-01" -> { scannerId: "SCANNER-01", canonicalEmail: "scanner01@sageuniversity.in" }
   * - "scanner-01" -> { scannerId: "SCANNER-01", canonicalEmail: "scanner01@sageuniversity.in" }
   * - "scanner01"  -> { scannerId: "SCANNER-01", canonicalEmail: "scanner01@sageuniversity.in" }
   * - "scanner1"   -> { scannerId: "SCANNER-01", canonicalEmail: "scanner01@sageuniversity.in" }
   * - "scanner01@sageuniversity.in" -> { scannerId: "SCANNER-01", canonicalEmail: "scanner01@sageuniversity.in" }
   * - "scanner-01@sageuniversity.in" -> { scannerId: "SCANNER-01", canonicalEmail: "scanner01@sageuniversity.in" }
   */
  public static normalizeScannerIdentifier(input: string): {
    scannerId: string;
    canonicalEmail: string;
  } {
    const raw = input.trim();
    const upper = raw.toUpperCase();

    // 1. Direct number / code pattern e.g. "SCANNER-01", "SCANNER_01", "SCANNER01", "SCANNER-1"
    const directMatch = upper.match(/^SCANNER[-_]?(\d+)$/);
    if (directMatch) {
      const num = parseInt(directMatch[1], 10);
      const padded = num < 10 ? `0${num}` : `${num}`;
      const scannerId = `SCANNER-${padded}`;
      const canonicalEmail = `scanner${padded}@sageuniversity.in`;
      return { scannerId, canonicalEmail };
    }

    // 2. Email pattern e.g. "scanner01@...", "scanner-01@...", "scanner1@..."
    const emailMatch = upper.match(/^SCANNER[-_]?(\d+)@/);
    if (emailMatch) {
      const num = parseInt(emailMatch[1], 10);
      const padded = num < 10 ? `0${num}` : `${num}`;
      const scannerId = `SCANNER-${padded}`;
      const canonicalEmail = `scanner${padded}@sageuniversity.in`;
      return { scannerId, canonicalEmail };
    }

    // 3. Fallback for custom or legacy accounts
    return {
      scannerId: upper,
      canonicalEmail: raw.toLowerCase(),
    };
  }

  /**
   * Synchronizes and ensures the minimum 10 required scanner operator accounts
   * (SCANNER-01 through SCANNER-10) exist in the database with the ENTRY_OPERATOR role.
   * Can be invoked during server startup or dynamically.
   */
  public static async syncInitialScannerAccounts(): Promise<void> {
    const defaultPassword =
      process.env.SCANNER_DEFAULT_PASSWORD ||
      process.env.ENTRY_OPERATOR_PASSWORD ||
      "VolunteerPass$2026";

    for (let i = 1; i <= 10; i++) {
      const padded = i < 10 ? `0${i}` : `${i}`;
      const scannerId = `SCANNER-${padded}`;
      const email = `scanner${padded}@sageuniversity.in`;

      // Check for per-scanner password override in environment (e.g. SCANNER_01_PASSWORD)
      const envKey = `SCANNER_${padded}_PASSWORD`;
      const specificPassword = process.env[envKey] || defaultPassword;
      const passwordHash = await bcrypt.hash(specificPassword, 10);

      await prisma.user.upsert({
        where: { email },
        update: {
          name: scannerId,
          role: Role.ENTRY_OPERATOR,
          isEmailVerified: true,
          // Only update passwordHash if not already set
        },
        create: {
          email,
          name: scannerId,
          passwordHash,
          role: Role.ENTRY_OPERATOR,
          isEmailVerified: true,
        },
      });
    }

    // Also synchronize legacy scanner@sageuniversity.in as alias to SCANNER-01 if it exists
    const legacyEmail = (process.env.ENTRY_OPERATOR_EMAIL || "scanner@sageuniversity.in").trim().toLowerCase();
    if (legacyEmail && !legacyEmail.match(/^scanner0[1-9]@/)) {
      const legacyHash = await bcrypt.hash(defaultPassword, 10);
      await prisma.user.upsert({
        where: { email: legacyEmail },
        update: {
          role: Role.ENTRY_OPERATOR,
          name: "SCANNER-01",
          isEmailVerified: true,
        },
        create: {
          email: legacyEmail,
          name: "SCANNER-01",
          passwordHash: legacyHash,
          role: Role.ENTRY_OPERATOR,
          isEmailVerified: true,
        },
      });
    }
  }

  /**
   * Atomically acquires an exclusive active session for a Scanner ID.
   *
   * Core Security Invariant:
   * - If scanner ID already has an active, unexpired session -> REJECT with 409 Conflict.
   * - If simultaneous concurrent login requests arrive -> PostgreSQL unique constraint
   *   or atomic conditional update guarantees EXACTLY ONE succeeds and the other receives 409.
   * - Device A remains logged in; Device B receives "Scanner-XX is already active on another device."
   */
  public static async acquireScannerSession(
    userId: string,
    scannerId: string
  ): Promise<{
    sessionToken: string;
    scannerId: string;
    expiresAt: Date;
  }> {
    const sessionToken = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SCANNER_LEASE_DURATION_MS);

    return await prisma.$transaction(async (tx) => {
      // 1. Look up existing session record for this scanner ID
      const existing = await tx.scannerSession.findUnique({
        where: { scannerId },
      });

      if (!existing) {
        // No session has ever been created for this scanner ID -> create new exclusive lease
        try {
          await tx.scannerSession.create({
            data: {
              userId,
              scannerId,
              sessionToken,
              isActive: true,
              lastHeartbeat: now,
              expiresAt,
            },
          });

          return { sessionToken, scannerId, expiresAt };
        } catch (err: any) {
          // Prisma P2002: unique constraint violation on scannerId
          // This occurs when a simultaneous concurrent login created the record milliseconds earlier.
          if (err?.code === "P2002" || err?.message?.includes("P2002")) {
            throw new HttpError(`${scannerId} is already active on another device.`, 409);
          }
          throw err;
        }
      }

      // 2. Record exists. Check if it holds an active, unexpired lease on another device
      if (existing.isActive && existing.expiresAt > now) {
        throw new HttpError(`${scannerId} is already active on another device.`, 409);
      }

      // 3. Session exists but is inactive (logged out) or expired (crashed/abandoned).
      // Atomically claim the lease using conditional update.
      const updated = await tx.scannerSession.updateMany({
        where: {
          scannerId,
          OR: [
            { isActive: false },
            { expiresAt: { lte: now } },
          ],
        },
        data: {
          userId,
          sessionToken,
          isActive: true,
          lastHeartbeat: now,
          expiresAt,
        },
      });

      if (updated.count === 0) {
        // Another concurrent request claimed the lease first
        throw new HttpError(`${scannerId} is already active on another device.`, 409);
      }

      return { sessionToken, scannerId, expiresAt };
    });
  }

  /**
   * Heartbeat to extend active session lease.
   * Invoked periodically (e.g. every 30 seconds) by active scanner devices.
   */
  public static async heartbeatScannerSession(
    userId: string,
    sessionToken: string
  ): Promise<{ active: boolean; scannerId: string; expiresAt: Date }> {
    if (!sessionToken) {
      throw new HttpError("Session token is required for heartbeat", 401);
    }

    const now = new Date();
    const newExpiresAt = new Date(now.getTime() + SCANNER_LEASE_DURATION_MS);

    // Update lease only if session matches the caller's active sessionToken
    const updated = await prisma.scannerSession.updateMany({
      where: {
        userId,
        sessionToken,
        isActive: true,
        expiresAt: { gt: now },
      },
      data: {
        lastHeartbeat: now,
        expiresAt: newExpiresAt,
      },
    });

    if (updated.count === 0) {
      throw new HttpError(
        "Scanner session has expired or is active on another device.",
        401
      );
    }

    const session = await prisma.scannerSession.findUnique({
      where: { userId },
      select: { scannerId: true, expiresAt: true },
    });

    return {
      active: true,
      scannerId: session?.scannerId || "SCANNER",
      expiresAt: session?.expiresAt || newExpiresAt,
    };
  }

  /**
   * Releases an active session on clean user logout.
   * Immediately frees the Scanner ID for login on another device.
   */
  public static async releaseScannerSession(
    userId: string,
    sessionToken?: string
  ): Promise<void> {
    const whereClause: any = { userId };
    if (sessionToken) {
      whereClause.sessionToken = sessionToken;
    }

    await prisma.scannerSession.updateMany({
      where: whereClause,
      data: {
        isActive: false,
        expiresAt: new Date(0), // Set to past to immediately expire
      },
    });
  }

  /**
   * Validates whether a given userId and sessionToken hold an active, unexpired scanner lease.
   * Automatically touches lastHeartbeat to keep the session alive during active scanning.
   */
  public static async validateActiveSession(
    userId: string,
    sessionToken: string
  ): Promise<{ isValid: boolean; scannerId: string }> {
    if (!sessionToken) {
      return { isValid: false, scannerId: "" };
    }

    const now = new Date();
    const session = await prisma.scannerSession.findUnique({
      where: { userId },
    });

    if (!session || !session.isActive || session.sessionToken !== sessionToken) {
      return { isValid: false, scannerId: "" };
    }

    if (session.expiresAt <= now) {
      // Lease has expired
      return { isValid: false, scannerId: session.scannerId };
    }

    // Touch heartbeat on active scanner requests (natural renewal)
    const newExpiresAt = new Date(now.getTime() + SCANNER_LEASE_DURATION_MS);
    await prisma.scannerSession.update({
      where: { id: session.id },
      data: {
        lastHeartbeat: now,
        expiresAt: newExpiresAt,
      },
    });

    return { isValid: true, scannerId: session.scannerId };
  }

  /**
   * Returns current active status for all 10 standard scanner IDs.
   * Useful for administrative diagnostics / overview.
   */
  public static async getAllScannersStatus(): Promise<
    Array<{
      scannerId: string;
      isActive: boolean;
      lastHeartbeat?: Date;
      expiresAt?: Date;
    }>
  > {
    const now = new Date();
    const sessions = await prisma.scannerSession.findMany({
      select: {
        scannerId: true,
        isActive: true,
        lastHeartbeat: true,
        expiresAt: true,
      },
    });

    const sessionMap = new Map(sessions.map((s) => [s.scannerId, s]));

    return INITIAL_SCANNER_IDS.map((scannerId) => {
      const sess = sessionMap.get(scannerId);
      const isCurrentlyActive = Boolean(sess && sess.isActive && sess.expiresAt > now);
      return {
        scannerId,
        isActive: isCurrentlyActive,
        lastHeartbeat: sess?.lastHeartbeat,
        expiresAt: sess?.expiresAt,
      };
    });
  }
}
