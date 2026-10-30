import crypto from "crypto";
import * as XLSX from "xlsx";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus, ParticipantCategory, Prisma } from "../../../generated/prisma/client";
import { generateTicketNumber, generateQrToken } from "./pass-qr.service";
import { PassQrEmailService } from "./pass-qr-email.service";
import { SponsoredPassService, generateSponsoredOrderId } from "./sponsored-pass.service";

export interface CreateJobInput {
  fileName: string;
  fileBuffer?: Buffer;
  rows?: Array<{ name?: string; email?: string; contactNumber?: string; phone?: string }>;
  adminUser?: { id: string; email: string };
  batchSize?: number;
}

export interface JobSummary {
  id: string;
  fileName: string;
  fileChecksum: string | null;
  status: string;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  issuedCount: number;
  failedIssuanceCount: number;
  cancelledCount?: number;
  emailQueuedCount: number;
  emailSentCount: number;
  emailFailedCount: number;
  emailRetryingCount: number;
  remainingIssuanceCount: number;
  remainingEmailCount: number;

  // Frontend aliases for complete compatibility
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  passesIssued: number;
  passFailures: number;
  emailsSent: number;
  emailsAwaitingRetry: number;
  emailsPermanentlyFailed: number;
  lastError: string | null;

  adminEmail: string | null;
  batchSize: number;
  processedRows: number;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_BATCH_SIZE = 20;
const MAX_EMAIL_RETRIES = 3;
const EMAIL_DISPATCH_DELAY_MS = process.env.TEST_EMAIL_SUPPRESSION === "true" ? 10 : 250; // Rate limit protection

export class SponsoredPassQueueService {
  /**
   * Computes SHA-256 checksum of file buffer for deduplication / concurrent lock
   */
  public static computeChecksum(buffer: Buffer): string {
    return crypto.createHash("sha256").update(buffer).digest("hex");
  }

  /**
   * 1. CREATE JOB & VALIDATE ENTIRE FILE
   * Validates the spreadsheet, creates the persistent SponsoredPassJob and SponsoredPassJobItem records.
   * Completely durable — survives server restarts.
   */
  public static async createJob(input: CreateJobInput): Promise<{
    job: JobSummary;
    validation: any;
  }> {
    const { fileName, fileBuffer, rows, adminUser } = input;
    const batchSize = Math.max(5, Math.min(100, input.batchSize || DEFAULT_BATCH_SIZE));

    if (!fileBuffer && (!rows || rows.length === 0)) {
      throw new HttpError("No Excel/CSV file buffer or recipient rows provided.", 400);
    }

    const checksum = fileBuffer ? this.computeChecksum(fileBuffer) : null;

    // Check for an active job to prevent accidental concurrent bulk jobs
    const activeJob = await prisma.sponsoredPassJob.findFirst({
      where: {
        status: { in: ["PENDING", "PROCESSING"] },
      },
    });

    if (activeJob) {
      // Check if this active job is stale (no updates or activity for > 15 minutes)
      const STALE_JOB_TIMEOUT_MS = 15 * 60 * 1000;
      const isStale = Date.now() - new Date(activeJob.updatedAt).getTime() > STALE_JOB_TIMEOUT_MS;
      if (isStale) {
        // Automatically mark stale abandoned job as CANCELLED to unblock the system
        await prisma.sponsoredPassJob.update({
          where: { id: activeJob.id },
          data: {
            status: "CANCELLED",
            errorMessage: `Job timed out or was abandoned without activity since ${activeJob.updatedAt.toISOString()}. Automatically cancelled to unblock new uploads.`,
            completedAt: new Date(),
          },
        });
        await prisma.sponsoredPassJobItem.updateMany({
          where: { jobId: activeJob.id, issuanceStatus: "PENDING" },
          data: {
            issuanceStatus: "CANCELLED",
            emailDeliveryStatus: "CANCELLED",
            issuanceError: "Abandoned job automatically cancelled to unblock queue.",
          },
        });
      } else {
        throw new HttpError(
          `Another bulk job is currently in progress (${activeJob.fileName} [Job ID: ${activeJob.id}, Status: ${activeJob.status}]). Please wait for it to complete or cancel it before uploading a new file.`,
          409
        );
      }
    }

    // Check for an identical file checksum in past active or completed jobs to prevent redundant uploads
    if (checksum) {
      const existingChecksumJob = await prisma.sponsoredPassJob.findFirst({
        where: {
          fileChecksum: checksum,
          status: { not: "CANCELLED" },
        },
      });

      if (existingChecksumJob) {
        throw new HttpError(
          `A bulk job for this exact file was already created (Job ID: ${existingChecksumJob.id}, Status: ${existingChecksumJob.status}). Please inspect or manage the existing job.`,
          409
        );
      }
    }

    // Run file validation
    const validationResult = await SponsoredPassService.validateExcel({
      buffer: fileBuffer,
      rows,
    });

    // Create job and all row items atomically
    const job = await prisma.$transaction(async (tx) => {
      const newJob = await tx.sponsoredPassJob.create({
        data: {
          fileName: fileName || "sponsored_passes.xlsx",
          fileChecksum: checksum,
          status: "PENDING",
          totalRows: validationResult.totalRows,
          validCount: validationResult.validCount,
          invalidCount: validationResult.invalidCount,
          duplicateCount: validationResult.duplicateCount,
          issuedCount: 0,
          failedIssuanceCount: 0,
          emailQueuedCount: 0,
          emailSentCount: 0,
          emailFailedCount: 0,
          adminUserId: adminUser?.id || null,
          adminEmail: adminUser?.email || null,
          batchSize,
          processedRows: 0,
        },
      });

      // Prepare item records
      const itemData = validationResult.rows.map((r) => {
        return {
          jobId: newJob.id,
          rowNumber: r.rowNumber,
          name: r.name || "",
          email: (r.email || "").toLowerCase().trim(),
          contactNumber: r.contactNumber || "",
          cleanPhone: r.cleanPhone || null,
          validationStatus: r.status,
          validationErrors: r.errors.length > 0 ? r.errors : Prisma.JsonNull,
          issuanceStatus: r.status === "VALID" ? "PENDING" : "SKIPPED",
          emailDeliveryStatus: "NOT_QUEUED",
        };
      });

      // Chunked insert if many rows (e.g. batches of 250)
      const chunkSize = 250;
      for (let i = 0; i < itemData.length; i += chunkSize) {
        const slice = itemData.slice(i, i + chunkSize);
        await tx.sponsoredPassJobItem.createMany({
          data: slice,
        });
      }

      return newJob;
    });

    const summary = await this.getJobSummary(job.id);
    return {
      job: summary,
      validation: validationResult,
    };
  }

  private static isProcessingPasses = false;

  /**
   * 2. START / EXECUTE BATCHED PASS ISSUANCE
   * Processes the job in bounded, transactional chunks of rows.
   * Completely idempotent: if a row was already issued or exists in DB, it is safely recorded without duplication.
   */
  public static async processJobBatches(
    jobId: string,
    options?: { maxBatches?: number; processEmailsImmediately?: boolean }
  ): Promise<JobSummary> {
    if (this.isProcessingPasses) {
      console.log(`[SPONSORED PASS QUEUE: LOCK] Another bulk pass creation job is currently executing. Deferring job ${jobId}.`);
      return this.getJobSummary(jobId);
    }

    this.isProcessingPasses = true;
    try {
      return await this.executeJobBatchesInternal(jobId, options);
    } finally {
      this.isProcessingPasses = false;
    }
  }

  private static async executeJobBatchesInternal(
    jobId: string,
    options?: { maxBatches?: number; processEmailsImmediately?: boolean }
  ): Promise<JobSummary> {
    const job = await prisma.sponsoredPassJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new HttpError(`Job not found: ${jobId}`, 404);
    }

    if (job.status === "COMPLETED" || job.status === "COMPLETED_WITH_FAILURES" || job.status === "CANCELLED") {
      return this.getJobSummary(jobId);
    }

    // Mark job as PROCESSING
    await prisma.sponsoredPassJob.update({
      where: { id: jobId },
      data: {
        status: "PROCESSING",
        startedAt: job.startedAt || new Date(),
        errorMessage: null,
      },
    });

    // Fetch default Festival Pass
    const festivalPass = await prisma.pass.findFirst({
      where: {
        OR: [
          { slug: "euphoria-2026-general" },
          { name: { contains: "Euphoria", mode: "insensitive" } },
        ],
      },
    });

    if (!festivalPass) {
      await prisma.sponsoredPassJob.update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          errorMessage: "Default Festival Pass configuration not found in database.",
        },
      });
      throw new HttpError("Default Festival Pass configuration not found in database.", 500);
    }

    const batchSize = job.batchSize || DEFAULT_BATCH_SIZE;
    let batchesProcessed = 0;
    const maxBatches = options?.maxBatches || 999999;

    try {
      while (batchesProcessed < maxBatches) {
        // Concurrency check: Abort immediately if the job has been cancelled or completed
        const checkJob = await prisma.sponsoredPassJob.findUnique({
          where: { id: jobId },
          select: { status: true },
        });
        if (checkJob?.status === "CANCELLED" || checkJob?.status === "COMPLETED" || checkJob?.status === "COMPLETED_WITH_FAILURES") {
          break;
        }

        // Process this batch in a single atomic transaction with row locking
        let batchResult: { processedCount: number; batchIssuedCount: number; batchDuplicateCount: number; pendingRemaining: number } = {
          processedCount: 0,
          batchIssuedCount: 0,
          batchDuplicateCount: 0,
          pendingRemaining: 0,
        };
        try {
          batchResult = await prisma.$transaction(
            async (tx) => {
              // 1. Select candidate IDs with FOR UPDATE SKIP LOCKED to prevent concurrent worker collisions
              const lockedRows: Array<{ id: string }> = await tx.$queryRaw`
                SELECT id FROM "SponsoredPassJobItem"
                WHERE "jobId" = ${jobId}
                  AND "issuanceStatus" = 'PENDING'
                  AND "validationStatus" = 'VALID'
                ORDER BY "rowNumber" ASC
                LIMIT ${batchSize}
                FOR UPDATE SKIP LOCKED
              `;

              if (!lockedRows || lockedRows.length === 0) {
                return { processedCount: 0, batchIssuedCount: 0, batchDuplicateCount: 0, pendingRemaining: 0 };
              }

              const lockedIds = lockedRows.map((r) => r.id);
              const pendingItems = await tx.sponsoredPassJobItem.findMany({
                where: { id: { in: lockedIds } },
                orderBy: { rowNumber: "asc" },
              });

              // 2. Pre-fetch all confirmed holders matching any email or phone in this batch in ONE single query
              const batchEmails = pendingItems.map((i) => i.email.toLowerCase().trim()).filter(Boolean);
              const batchPhones = pendingItems.map((i) => i.cleanPhone).filter((p): p is string => Boolean(p));

              const existingHolders = await tx.passHolder.findMany({
                where: {
                  isActive: true,
                  passPurchase: {
                    status: RegistrationStatus.CONFIRMED,
                  },
                  OR: [
                    { email: { in: batchEmails, mode: "insensitive" } },
                    ...(batchPhones.length > 0 ? [{ phone: { in: batchPhones } }] : []),
                  ],
                },
                include: {
                  passPurchase: {
                    select: { passNumber: true, orderSource: true },
                  },
                },
              });

              const existingByEmail = new Map<string, (typeof existingHolders)[0]>();
              const existingByPhone = new Map<string, (typeof existingHolders)[0]>();
              for (const h of existingHolders) {
                if (h.email) existingByEmail.set(h.email.toLowerCase().trim(), h);
                if (h.phone) existingByPhone.set(h.phone.trim(), h);
              }

              const batchIssuedEmails = new Set<string>();
              const batchIssuedPhones = new Set<string>();
              const usedOrderIds = new Set<string>();
              const usedTicketNumbers = new Set<string>();
              const usedQrTokens = new Set<string>();

              let batchIssuedCount = 0;
              let batchDuplicateCount = 0;

              const validBatchItems: typeof pendingItems = [];

              for (const item of pendingItems) {
                const rawEmail = item.email.toLowerCase().trim();
                const phoneDigits = item.cleanPhone;

                // Check against database holders
                let existing = existingByEmail.get(rawEmail);
                if (!existing && phoneDigits) {
                  existing = existingByPhone.get(phoneDigits);
                }

                // Check against duplicates within the same batch
                if (!existing && (batchIssuedEmails.has(rawEmail) || (phoneDigits && batchIssuedPhones.has(phoneDigits)))) {
                  await tx.sponsoredPassJobItem.update({
                    where: { id: item.id },
                    data: {
                      issuanceStatus: "SKIPPED",
                      validationStatus: "DUPLICATE",
                      issuanceError: "Duplicate recipient within the same batch or file.",
                    },
                  });
                  batchDuplicateCount++;
                  continue;
                }

                if (existing) {
                  await tx.sponsoredPassJobItem.update({
                    where: { id: item.id },
                    data: {
                      issuanceStatus: "SKIPPED",
                      validationStatus: "DUPLICATE",
                      orderId: existing.passPurchase.passNumber,
                      ticketNumber: existing.ticketNumber,
                      issuanceError: `Pass already exists in database (Order: ${existing.passPurchase.passNumber}, Source: ${existing.passPurchase.orderSource})`,
                    },
                  });
                  batchDuplicateCount++;
                  continue;
                }

                batchIssuedEmails.add(rawEmail);
                if (phoneDigits) batchIssuedPhones.add(phoneDigits);
                validBatchItems.push(item);
              }

              // Bulk create purchases & holders for valid items in this batch
              if (validBatchItems.length > 0) {
                const purchasesData = validBatchItems.map((item) => {
                  let orderId = generateSponsoredOrderId();
                  while (usedOrderIds.has(orderId)) {
                    orderId = generateSponsoredOrderId();
                  }
                  usedOrderIds.add(orderId);

                  return {
                    passNumber: orderId,
                    passId: festivalPass.id,
                    userId: null,
                    fullName: item.name,
                    email: item.email.toLowerCase().trim(),
                    phone: item.cleanPhone || item.contactNumber,
                    participantCategory: ParticipantCategory.OTHER_COLLEGE,
                    collegeName: "Sponsored / Barter Partner",
                    quantity: 1,
                    unitPrice: new Prisma.Decimal(0),
                    subtotal: new Prisma.Decimal(0),
                    discountAmount: new Prisma.Decimal(0),
                    finalAmount: new Prisma.Decimal(0),
                    currency: "INR",
                    pricingPhaseId: null,
                    pricingPhaseName: "Sponsored Barter",
                    status: RegistrationStatus.CONFIRMED,
                    orderSource: "SPONSORED_BARTER",
                    isEmailVerified: true,
                    emailVerifiedAt: new Date(),
                    confirmationEmailSent: false,
                    confirmationEmailSentAt: null,
                  };
                });

                const createdPurchases: any[] = await (tx.passPurchase as any).createManyAndReturn({
                  data: purchasesData,
                  select: { id: true, passNumber: true, email: true },
                });
                const purchaseByPassNumber = new Map(createdPurchases.map((p) => [p.passNumber, p]));

                const holdersData = validBatchItems.map((item, idx) => {
                  const p = purchaseByPassNumber.get(purchasesData[idx].passNumber)!;

                  let ticketNumber = generateTicketNumber();
                  while (usedTicketNumbers.has(ticketNumber)) {
                    ticketNumber = generateTicketNumber();
                  }
                  usedTicketNumbers.add(ticketNumber);

                  let qrToken = generateQrToken();
                  while (usedQrTokens.has(qrToken)) {
                    qrToken = generateQrToken();
                  }
                  usedQrTokens.add(qrToken);

                  return {
                    passPurchaseId: p.id,
                    holderIndex: 1,
                    fullName: item.name,
                    email: item.email.toLowerCase().trim(),
                    phone: item.cleanPhone || item.contactNumber,
                    ticketNumber,
                    qrToken,
                    qrGeneratedAt: new Date(),
                    isActive: true,
                  };
                });

                const createdHolders: any[] = await (tx.passHolder as any).createManyAndReturn({
                  data: holdersData,
                  select: { id: true, passPurchaseId: true, ticketNumber: true },
                });
                const holderByPurchaseId = new Map(createdHolders.map((h) => [h.passPurchaseId, h]));

                // Update job items with their generated pass & ticket records
                for (let i = 0; i < validBatchItems.length; i++) {
                  const item = validBatchItems[i];
                  const p = purchaseByPassNumber.get(purchasesData[i].passNumber)!;
                  const h = holderByPurchaseId.get(p.id)!;

                  await tx.sponsoredPassJobItem.update({
                    where: { id: item.id },
                    data: {
                      issuanceStatus: "ISSUED",
                      orderId: p.passNumber,
                      ticketNumber: h.ticketNumber,
                      passPurchaseId: p.id,
                      passHolderId: h.id,
                      emailDeliveryStatus: "QUEUED",
                    },
                  });
                  batchIssuedCount++;
                }
              }

              const remainingCount = await tx.sponsoredPassJobItem.count({
                where: {
                  jobId,
                  issuanceStatus: "PENDING",
                  validationStatus: "VALID",
                },
              });

              return {
                processedCount: pendingItems.length,
                batchIssuedCount,
                batchDuplicateCount,
                pendingRemaining: remainingCount,
              };
            },
            {
              timeout: 15000,
            }
          );
        } catch (batchErr: any) {
          console.error(`[SPONSORED PASS QUEUE: BATCH ERROR] Job ${jobId}:`, batchErr);
          await prisma.sponsoredPassJob.update({
            where: { id: jobId },
            data: {
              errorMessage: `Batch failed: ${batchErr?.message || String(batchErr)}`,
            },
          }).catch(() => null);
          break;
        }

        if (batchResult.processedCount === 0) {
          break;
        }

        batchesProcessed++;

        // Increment aggregate metrics directly without slow table count scans
        await prisma.sponsoredPassJob.update({
          where: { id: jobId },
          data: {
            issuedCount: { increment: batchResult.batchIssuedCount },
            duplicateCount: { increment: batchResult.batchDuplicateCount },
            processedRows: { increment: batchResult.processedCount },
            errorMessage: null,
          },
        });

        if (batchResult.pendingRemaining === 0) {
          break;
        }
      }
    } catch (err: any) {
      console.error(`[SPONSORED PASS QUEUE: EXECUTION ERROR] Job ${jobId}:`, err);
      await prisma.sponsoredPassJob.update({
        where: { id: jobId },
        data: {
          errorMessage: `Processing error: ${err?.message || String(err)}`,
        },
      }).catch(() => null);
      throw err;
    }

    // Check if any pending items or emails remain
    const [remainingPending, pendingEmails, currentJobState] = await Promise.all([
      prisma.sponsoredPassJobItem.count({
        where: {
          jobId,
          issuanceStatus: "PENDING",
          validationStatus: "VALID",
        },
      }),
      prisma.sponsoredPassJobItem.count({
        where: {
          jobId,
          issuanceStatus: "ISSUED",
          emailDeliveryStatus: { in: ["QUEUED", "RETRYING", "SENDING"] },
        },
      }),
      prisma.sponsoredPassJob.findUnique({
        where: { id: jobId },
        select: { status: true, emailFailedCount: true },
      }),
    ]);

    // Never overwrite status if job was cancelled
    if (currentJobState?.status !== "CANCELLED") {
      const isAllDone = remainingPending === 0 && pendingEmails === 0;
      const finalStatus = isAllDone
        ? ((currentJobState?.emailFailedCount || 0) > 0 ? "COMPLETED_WITH_FAILURES" : "COMPLETED")
        : "PROCESSING";

      await prisma.sponsoredPassJob.update({
        where: { id: jobId },
        data: {
          status: finalStatus,
          completedAt: isAllDone ? new Date() : null,
        },
      });

      // Trigger asynchronous email processing if passes were issued
      if (options?.processEmailsImmediately !== false) {
        // Run email delivery queue in background (fire-and-forget without blocking response)
        setImmediate(() => {
          this.processJobEmailQueue(jobId).catch((err) => {
            console.error(`[SPONSORED PASS QUEUE: EMAIL WORKER ERROR] Job ${jobId}:`, err);
          });
        });
      }
    }

    return this.getJobSummary(jobId);
  }

  /**
   * 3. ASYNCHRONOUS EMAIL QUEUE WORKER & CRON PUMPER
   * Bounded batch processor that can run inside:
   * - Vercel Cron scheduled invocation (/api/cron/process-email-queue)
   * - Admin request polling (/api/admin/sponsored-passes/jobs/:id)
   * - Server background loop / restart auto-recovery
   *
   * Concurrency Safeguard:
   * Uses an atomic CAS update (WHERE emailDeliveryStatus IN ('QUEUED', 'RETRYING'))
   * inside a database transaction to claim items. Two concurrent workers will NEVER
   * claim or dispatch the same pass item.
   *
   * Crash Recovery:
   * Automatically detects and resets orphaned items stuck in 'SENDING' status
   * (>3 minutes old) back to 'RETRYING'.
   */
  public static async processNextQueuedEmailsBatch(
    batchLimit = 15,
    targetJobId?: string
  ): Promise<{
    claimedCount: number;
    sentCount: number;
    failedCount: number;
    retryingCount: number;
    orphansRecovered: number;
    remainingQueuedCount: number;
  }> {
    const now = new Date();
    const staleThreshold = new Date(Date.now() - 3 * 60 * 1000); // 3 minutes

    // 1. Recover any orphaned items stuck in 'SENDING' from a crashed/terminated worker
    const orphanRecovery = await prisma.sponsoredPassJobItem.updateMany({
      where: {
        ...(targetJobId ? { jobId: targetJobId } : {}),
        emailDeliveryStatus: "SENDING",
        updatedAt: { lte: staleThreshold },
      },
      data: {
        emailDeliveryStatus: "RETRYING",
        nextEmailRetryAt: now,
      },
    }).catch(() => ({ count: 0 }));

    // 2. Atomically select, lock, and claim candidates using FOR UPDATE SKIP LOCKED
    // This allows multiple concurrent workers to process disjoint batches with zero contention or double-sends.
    const targetLimit = Math.min(50, Math.max(1, batchLimit));
    const claimedRows = await prisma.$transaction(async (tx) => {
      const lockedRows: Array<{ id: string }> = targetJobId
        ? await tx.$queryRaw`
            SELECT id FROM "SponsoredPassJobItem"
            WHERE "jobId" = ${targetJobId}
              AND "issuanceStatus" = 'ISSUED'
              AND "emailDeliveryStatus" IN ('QUEUED', 'RETRYING')
              AND "passHolderId" IS NOT NULL
              AND ("nextEmailRetryAt" IS NULL OR "nextEmailRetryAt" <= ${now})
            ORDER BY "rowNumber" ASC
            LIMIT ${targetLimit}
            FOR UPDATE SKIP LOCKED
          `
        : await tx.$queryRaw`
            SELECT id FROM "SponsoredPassJobItem"
            WHERE "issuanceStatus" = 'ISSUED'
              AND "emailDeliveryStatus" IN ('QUEUED', 'RETRYING')
              AND "passHolderId" IS NOT NULL
              AND ("nextEmailRetryAt" IS NULL OR "nextEmailRetryAt" <= ${now})
            ORDER BY "rowNumber" ASC
            LIMIT ${targetLimit}
            FOR UPDATE SKIP LOCKED
          `;

      if (!lockedRows || lockedRows.length === 0) {
        return [];
      }

      const lockedIds = lockedRows.map((r) => r.id);

      await tx.sponsoredPassJobItem.updateMany({
        where: { id: { in: lockedIds } },
        data: {
          emailDeliveryStatus: "SENDING",
        },
      });

      return tx.sponsoredPassJobItem.findMany({
        where: { id: { in: lockedIds } },
        orderBy: { rowNumber: "asc" },
      });
    });

    if (claimedRows.length === 0) {
      const remainingQueuedCount = await prisma.sponsoredPassJobItem.count({
        where: {
          ...(targetJobId ? { jobId: targetJobId } : {}),
          issuanceStatus: "ISSUED",
          emailDeliveryStatus: { in: ["QUEUED", "RETRYING", "SENDING"] },
        },
      });
      return {
        claimedCount: 0,
        sentCount: 0,
        failedCount: 0,
        retryingCount: 0,
        orphansRecovered: orphanRecovery.count,
        remainingQueuedCount,
      };
    }

    let sentCount = 0;
    let failedCount = 0;
    let retryingCount = 0;
    const affectedJobIds = new Set<string>();

    for (const item of claimedRows) {
      if (!item.passHolderId) continue;
      affectedJobIds.add(item.jobId);

      try {
        if (EMAIL_DISPATCH_DELAY_MS > 0) {
          await new Promise((resolve) => setTimeout(resolve, EMAIL_DISPATCH_DELAY_MS));
        }

        await PassQrEmailService.deliverPassHolderQrEmail(item.passHolderId, {
          deliveryMethod: "BULK_MANUAL",
        });

        await prisma.sponsoredPassJobItem.update({
          where: { id: item.id },
          data: {
            emailDeliveryStatus: "SENT",
            emailAttempts: item.emailAttempts + 1,
            lastEmailError: null,
            nextEmailRetryAt: null,
          },
        }).catch(() => null);

        sentCount++;
      } catch (err: any) {
        const attempts = item.emailAttempts + 1;
        const errMsg = err?.message || "Email dispatch failed";

        if (attempts < MAX_EMAIL_RETRIES) {
          const backoffSeconds = Math.min(120, Math.pow(2, attempts) * 5);
          const nextRetry = new Date(Date.now() + backoffSeconds * 1000);

          await prisma.sponsoredPassJobItem.update({
            where: { id: item.id },
            data: {
              emailDeliveryStatus: "RETRYING",
              emailAttempts: attempts,
              nextEmailRetryAt: nextRetry,
              lastEmailError: errMsg,
            },
          }).catch(() => null);
          retryingCount++;
        } else {
          await prisma.sponsoredPassJobItem.update({
            where: { id: item.id },
            data: {
              emailDeliveryStatus: "FAILED",
              emailAttempts: attempts,
              nextEmailRetryAt: null,
              lastEmailError: `Permanently failed after ${attempts} attempts: ${errMsg}`,
            },
          }).catch(() => null);
          failedCount++;
        }
      }
    }

    // 4. Update metrics and completed status on all affected jobs
    for (const jId of affectedJobIds) {
      const [totalSent, totalFailed, totalQueued, remainingPasses, currentJobRecord] = await Promise.all([
        prisma.sponsoredPassJobItem.count({ where: { jobId: jId, emailDeliveryStatus: "SENT" } }),
        prisma.sponsoredPassJobItem.count({ where: { jobId: jId, emailDeliveryStatus: "FAILED" } }),
        prisma.sponsoredPassJobItem.count({
          where: { jobId: jId, emailDeliveryStatus: { in: ["QUEUED", "RETRYING", "SENDING"] } },
        }),
        prisma.sponsoredPassJobItem.count({
          where: { jobId: jId, issuanceStatus: "PENDING", validationStatus: "VALID" },
        }),
        prisma.sponsoredPassJob.findUnique({
          where: { id: jId },
          select: { status: true },
        }),
      ]);

      const isCancelled = currentJobRecord?.status === "CANCELLED";
      const isCompleted = !isCancelled && remainingPasses === 0 && totalQueued === 0;

      await prisma.sponsoredPassJob.update({
        where: { id: jId },
        data: {
          emailSentCount: totalSent,
          emailFailedCount: totalFailed,
          emailQueuedCount: totalQueued,
          ...(isCompleted ? {
            status: totalFailed > 0 ? "COMPLETED_WITH_FAILURES" : "COMPLETED",
            completedAt: new Date(),
          } : {}),
        },
      }).catch(() => null);
    }

    const remainingQueuedCount = await prisma.sponsoredPassJobItem.count({
      where: {
        ...(targetJobId ? { jobId: targetJobId } : {}),
        issuanceStatus: "ISSUED",
        emailDeliveryStatus: { in: ["QUEUED", "RETRYING", "SENDING"] },
      },
    });

    return {
      claimedCount: claimedRows.length,
      sentCount,
      failedCount,
      retryingCount,
      orphansRecovered: orphanRecovery.count,
      remainingQueuedCount,
    };
  }

  /**
   * 3B. LEGACY SINGLE-JOB EMAIL QUEUE WORKER
   * Wraps processNextQueuedEmailsBatch for a specific job ID.
   */
  public static async processJobEmailQueue(jobId: string): Promise<{
    processedCount: number;
    sentCount: number;
    failedCount: number;
    retryingCount: number;
  }> {
    const res = await this.processNextQueuedEmailsBatch(50, jobId);
    return {
      processedCount: res.claimedCount,
      sentCount: res.sentCount,
      failedCount: res.failedCount,
      retryingCount: res.retryingCount,
    };
  }

  /**
   * 4. RETRY FAILED EMAILS
   * Resets email status for already-issued passes without creating new passes.
   * Strictly idempotent.
   */
  public static async retryFailedEmails(jobId: string): Promise<{ retriedCount: number }> {
    const job = await prisma.sponsoredPassJob.findUnique({ where: { id: jobId } });
    if (!job) throw new HttpError(`Job not found: ${jobId}`, 404);

    const updateRes = await prisma.sponsoredPassJobItem.updateMany({
      where: {
        jobId,
        issuanceStatus: "ISSUED",
        emailDeliveryStatus: { in: ["FAILED", "NOT_QUEUED"] },
        passHolderId: { not: null },
      },
      data: {
        emailDeliveryStatus: "QUEUED",
        emailAttempts: 0,
        nextEmailRetryAt: null,
      },
    });

    // Trigger queue in background
    setImmediate(() => {
      this.processJobEmailQueue(jobId).catch((err) => {
        console.error(`[SPONSORED PASS QUEUE: RETRY WORKER ERROR] Job ${jobId}:`, err);
      });
    });

    return { retriedCount: updateRes.count };
  }

  /**
   * 4B. CANCEL BULK JOB
   * Atomically and safely cancels a pending or processing bulk job.
   * - Unprocessed (issuanceStatus = 'PENDING') items are marked as CANCELLED.
   * - Already issued passes, tickets, and sent emails are strictly preserved.
   * - Idempotent and concurrency-safe.
   */
  public static async cancelJob(
    jobId: string,
    adminUser?: { id?: string; email?: string }
  ): Promise<JobSummary> {
    const job = await prisma.sponsoredPassJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new HttpError(`Job not found: ${jobId}`, 404);
    }

    if (job.status === "COMPLETED" || job.status === "COMPLETED_WITH_FAILURES") {
      throw new HttpError("Cannot cancel an already completed job.", 400);
    }

    if (job.status === "CANCELLED") {
      return this.getJobSummary(jobId);
    }

    const cancelReason = adminUser?.email
      ? `Cancelled by administrator (${adminUser.email})`
      : "Cancelled by administrator";

    await prisma.$transaction(async (tx) => {
      const current = await tx.sponsoredPassJob.findUnique({
        where: { id: jobId },
      });

      if (!current) throw new HttpError(`Job not found: ${jobId}`, 404);
      if (current.status === "COMPLETED" || current.status === "COMPLETED_WITH_FAILURES") {
        throw new HttpError("Cannot cancel an already completed job.", 400);
      }
      if (current.status === "CANCELLED") return;

      // 1. Mark unprocessed PENDING items as CANCELLED
      await tx.sponsoredPassJobItem.updateMany({
        where: {
          jobId,
          issuanceStatus: "PENDING",
        },
        data: {
          issuanceStatus: "CANCELLED",
          emailDeliveryStatus: "CANCELLED",
          issuanceError: `${cancelReason} before pass creation.`,
        },
      });

      // 2. Mark the job itself as CANCELLED
      await tx.sponsoredPassJob.update({
        where: { id: jobId },
        data: {
          status: "CANCELLED",
          errorMessage: cancelReason,
          completedAt: new Date(),
          ...(adminUser?.email && !current.adminEmail ? { adminEmail: adminUser.email } : {}),
          ...(adminUser?.id && !current.adminUserId ? { adminUserId: adminUser.id } : {}),
        },
      });
    });

    return this.getJobSummary(jobId);
  }

  /**
   * 5. RESUME INTERRUPTED JOBS
   * Called on server boot or admin action to resume any incomplete jobs.
   * Chained sequentially to prevent concurrent issuance race conditions.
   */
  public static async resumeInterruptedJobs(): Promise<string[]> {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const staleThreshold = new Date(Date.now() - 15 * 60 * 1000);
    const interruptedJobs = await prisma.sponsoredPassJob.findMany({
      where: {
        status: { in: ["PENDING", "PROCESSING"] },
        createdAt: { gte: oneDayAgo },
        updatedAt: { gte: staleThreshold },
      },
      select: { id: true, fileName: true },
      orderBy: { createdAt: "asc" },
    });

    const resumedIds: string[] = [];
    if (interruptedJobs.length > 0) {
      setImmediate(async () => {
        for (const job of interruptedJobs) {
          console.log(`[SPONSORED PASS QUEUE: RESUMING] Resuming job ${job.id} (${job.fileName})`);
          try {
            await this.processJobBatches(job.id);
          } catch (err) {
            console.error(`[SPONSORED PASS QUEUE: RESUME ERROR] Job ${job.id}:`, err);
          }
        }
      });
      resumedIds.push(...interruptedJobs.map((j) => j.id));
    }

    return resumedIds;
  }

  /**
   * 6. GET JOB SUMMARY & METRICS
   */
  public static async getJobSummary(jobId: string): Promise<JobSummary> {
    const job = await prisma.sponsoredPassJob.findUnique({
      where: { id: jobId },
    });

    if (!job) throw new HttpError(`Job not found: ${jobId}`, 404);

    const [
      issuedCount,
      failedIssuanceCount,
      cancelledCount,
      emailSentCount,
      emailFailedCount,
      emailRetryingCount,
      emailQueuedCount,
      remainingIssuanceCount,
    ] = await Promise.all([
      prisma.sponsoredPassJobItem.count({ where: { jobId, issuanceStatus: "ISSUED" } }),
      prisma.sponsoredPassJobItem.count({ where: { jobId, issuanceStatus: "FAILED" } }),
      prisma.sponsoredPassJobItem.count({ where: { jobId, issuanceStatus: "CANCELLED" } }),
      prisma.sponsoredPassJobItem.count({ where: { jobId, emailDeliveryStatus: "SENT" } }),
      prisma.sponsoredPassJobItem.count({ where: { jobId, emailDeliveryStatus: "FAILED" } }),
      prisma.sponsoredPassJobItem.count({ where: { jobId, emailDeliveryStatus: "RETRYING" } }),
      prisma.sponsoredPassJobItem.count({ where: { jobId, emailDeliveryStatus: "QUEUED" } }),
      prisma.sponsoredPassJobItem.count({
        where: { jobId, issuanceStatus: "PENDING", validationStatus: "VALID" },
      }),
    ]);

    const remainingEmailCount = emailQueuedCount + emailRetryingCount;

    return {
      id: job.id,
      fileName: job.fileName,
      fileChecksum: job.fileChecksum,
      status: job.status,
      totalRows: job.totalRows,
      // Database field names
      validCount: job.validCount,
      invalidCount: job.invalidCount,
      duplicateCount: job.duplicateCount,
      issuedCount,
      failedIssuanceCount,
      cancelledCount,
      emailQueuedCount,
      emailSentCount,
      emailFailedCount,
      emailRetryingCount,
      remainingIssuanceCount,
      remainingEmailCount,
      // Frontend aliases
      validRows: job.validCount,
      invalidRows: job.invalidCount,
      duplicateRows: job.duplicateCount,
      passesIssued: issuedCount,
      passFailures: failedIssuanceCount,
      emailsSent: emailSentCount,
      emailsAwaitingRetry: emailRetryingCount,
      emailsPermanentlyFailed: emailFailedCount,
      lastError: job.errorMessage,
      // Details & Timestamps
      adminEmail: job.adminEmail,
      batchSize: job.batchSize,
      processedRows: job.processedRows,
      errorMessage: job.errorMessage,
      startedAt: job.startedAt ? job.startedAt.toISOString() : null,
      completedAt: job.completedAt ? job.completedAt.toISOString() : null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    };
  }

  /**
   * 7. GET JOB ITEMS (PAGINATED & FILTERED)
   */
  public static async getJobItems(params: {
    jobId: string;
    page?: number;
    limit?: number;
    filter?: "ALL" | "ISSUED" | "PENDING" | "FAILED" | "DUPLICATE" | "INVALID" | "EMAIL_FAILED" | "CANCELLED";
    search?: string;
  }) {
    const { jobId, filter = "ALL", search } = params;
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { jobId };
    if (filter === "ISSUED") where.issuanceStatus = "ISSUED";
    else if (filter === "PENDING") where.issuanceStatus = "PENDING";
    else if (filter === "CANCELLED") where.issuanceStatus = "CANCELLED";
    else if (filter === "FAILED") where.issuanceStatus = "FAILED";
    else if (filter === "DUPLICATE") where.validationStatus = "DUPLICATE";
    else if (filter === "INVALID") where.validationStatus = "INVALID";
    else if (filter === "EMAIL_FAILED") where.emailDeliveryStatus = "FAILED";

    if (search && search.trim()) {
      const s = search.trim();
      where.OR = [
        { name: { contains: s, mode: "insensitive" } },
        { email: { contains: s, mode: "insensitive" } },
        { contactNumber: { contains: s } },
        { orderId: { contains: s, mode: "insensitive" } },
        { ticketNumber: { contains: s, mode: "insensitive" } },
      ];
    }

    const [total, items] = await Promise.all([
      prisma.sponsoredPassJobItem.count({ where }),
      prisma.sponsoredPassJobItem.findMany({
        where,
        orderBy: { rowNumber: "asc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      items: items.map((i) => ({
        ...i,
        lastError:
          i.issuanceError ||
          i.lastEmailError ||
          (Array.isArray(i.validationErrors) ? (i.validationErrors as string[]).join("; ") : null),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * 8. EXPORT JOB FAILURES / REVIEW LIST AS EXCEL
   */
  public static async exportJobFailuresBuffer(jobId: string): Promise<Buffer> {
    const items = await prisma.sponsoredPassJobItem.findMany({
      where: {
        jobId,
        OR: [
          { validationStatus: { in: ["INVALID", "DUPLICATE"] } },
          { issuanceStatus: { in: ["FAILED", "CANCELLED"] } },
          { emailDeliveryStatus: "FAILED" },
        ],
      },
      orderBy: { rowNumber: "asc" },
    });

    const dataMatrix = [
      [
        "Row Number",
        "Name",
        "Email",
        "Contact Number",
        "Validation Status",
        "Issuance Status",
        "Email Status",
        "Order ID",
        "Error / Reason",
      ],
      ...items.map((i) => [
        i.rowNumber,
        i.name,
        i.email,
        i.contactNumber,
        i.validationStatus,
        i.issuanceStatus,
        i.emailDeliveryStatus,
        i.orderId || "N/A",
        i.issuanceError ||
        i.lastEmailError ||
        (Array.isArray(i.validationErrors) ? (i.validationErrors as string[]).join("; ") : "N/A"),
      ]),
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(dataMatrix);
    XLSX.utils.book_append_sheet(wb, ws, "Failures & Review");
    return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  }

  /**
   * 9. LIST RECENT JOBS
   */
  public static async listJobs(params: { page?: number; limit?: number }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(50, Math.max(1, params.limit || 10));
    const skip = (page - 1) * limit;

    const [total, jobs] = await Promise.all([
      prisma.sponsoredPassJob.count(),
      prisma.sponsoredPassJob.findMany({
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    const mappedJobs = jobs.map((job) => ({
      id: job.id,
      fileName: job.fileName,
      fileChecksum: job.fileChecksum,
      status: job.status,
      totalRows: job.totalRows,
      // Database field names
      validCount: job.validCount,
      invalidCount: job.invalidCount,
      duplicateCount: job.duplicateCount,
      issuedCount: job.issuedCount,
      failedIssuanceCount: job.failedIssuanceCount,
      emailQueuedCount: job.emailQueuedCount,
      emailSentCount: job.emailSentCount,
      emailFailedCount: job.emailFailedCount,
      emailRetryingCount: 0,
      errorMessage: job.errorMessage,
      // Frontend field name aliases
      validRows: job.validCount,
      invalidRows: job.invalidCount,
      duplicateRows: job.duplicateCount,
      passesIssued: job.issuedCount,
      passFailures: job.failedIssuanceCount,
      emailsSent: job.emailSentCount,
      emailsAwaitingRetry: 0,
      emailsPermanentlyFailed: job.emailFailedCount,
      lastError: job.errorMessage,
      // Metadata
      adminEmail: job.adminEmail,
      batchSize: job.batchSize,
      processedRows: job.processedRows,
      startedAt: job.startedAt ? job.startedAt.toISOString() : null,
      completedAt: job.completedAt ? job.completedAt.toISOString() : null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    }));

    return {
      jobs: mappedJobs,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}

