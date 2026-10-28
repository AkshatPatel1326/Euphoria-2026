-- =============================================================================
-- Migration: 20261028100000_add_sponsored_pass_jobs
-- Dialect: PostgreSQL 11+
-- Integrity: Durable, Resumable Sponsored & Barter Pass Bulk Processing
-- =============================================================================

CREATE TABLE IF NOT EXISTS "SponsoredPassJob" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileChecksum" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "validCount" INTEGER NOT NULL DEFAULT 0,
    "invalidCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "issuedCount" INTEGER NOT NULL DEFAULT 0,
    "failedIssuanceCount" INTEGER NOT NULL DEFAULT 0,
    "emailQueuedCount" INTEGER NOT NULL DEFAULT 0,
    "emailSentCount" INTEGER NOT NULL DEFAULT 0,
    "emailFailedCount" INTEGER NOT NULL DEFAULT 0,
    "adminUserId" TEXT,
    "adminEmail" TEXT,
    "batchSize" INTEGER NOT NULL DEFAULT 25,
    "processedRows" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SponsoredPassJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SponsoredPassJobItem" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "contactNumber" TEXT NOT NULL,
    "cleanPhone" TEXT,
    "validationStatus" TEXT NOT NULL DEFAULT 'VALID',
    "validationErrors" JSONB,
    "issuanceStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "orderId" TEXT,
    "ticketNumber" TEXT,
    "passPurchaseId" TEXT,
    "passHolderId" TEXT,
    "issuanceError" TEXT,
    "emailDeliveryStatus" TEXT NOT NULL DEFAULT 'NOT_QUEUED',
    "emailAttempts" INTEGER NOT NULL DEFAULT 0,
    "nextEmailRetryAt" TIMESTAMP(3),
    "lastEmailError" TEXT,
    "emailMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SponsoredPassJobItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SponsoredPassJobItem_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "SponsoredPassJob"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "SponsoredPassJob_status_idx" ON "SponsoredPassJob"("status");
CREATE INDEX IF NOT EXISTS "SponsoredPassJob_createdAt_idx" ON "SponsoredPassJob"("createdAt");
CREATE INDEX IF NOT EXISTS "SponsoredPassJobItem_jobId_idx" ON "SponsoredPassJobItem"("jobId");
CREATE INDEX IF NOT EXISTS "SponsoredPassJobItem_issuanceStatus_idx" ON "SponsoredPassJobItem"("issuanceStatus");
CREATE INDEX IF NOT EXISTS "SponsoredPassJobItem_emailDeliveryStatus_idx" ON "SponsoredPassJobItem"("emailDeliveryStatus");
CREATE INDEX IF NOT EXISTS "SponsoredPassJobItem_email_idx" ON "SponsoredPassJobItem"("email");
CREATE INDEX IF NOT EXISTS "SponsoredPassJobItem_cleanPhone_idx" ON "SponsoredPassJobItem"("cleanPhone");
