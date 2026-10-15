-- =============================================================================
-- Migration: 20261016000000_add_pass_pricing_phases_and_financial_snapshots
-- Dialect: PostgreSQL 11+
-- Integrity: Exact Monetary Representation, Partial Unique Index, Zero Downtime
-- =============================================================================

-- 1. Create PassPricingPhase Table
CREATE TABLE IF NOT EXISTS "PassPricingPhase" (
    "id" TEXT NOT NULL,
    "passId" TEXT NOT NULL,
    "phaseName" TEXT NOT NULL,
    "price" NUMERIC(10, 2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PassPricingPhase_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PassPricingPhase_price_check" CHECK ("price" >= 0)
);

-- 2. Add Exact Monetary Snapshot Columns to PassPurchase (All Nullable Initially)
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "unitPrice" NUMERIC(10, 2);
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "subtotal" NUMERIC(10, 2);
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "discountAmount" NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "discountType" TEXT;
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "discountCode" TEXT;
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "finalAmount" NUMERIC(10, 2);
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "course" TEXT;
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "graduationYear" TEXT;
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "referenceType" TEXT;
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "referenceName" TEXT;
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "pricingPhaseId" TEXT;
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "pricingPhaseName" TEXT;

-- 3. Add Monetary Integrity Check Constraint on PassPurchase
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PassPurchase_amounts_check'
    ) THEN
        ALTER TABLE "PassPurchase" ADD CONSTRAINT "PassPurchase_amounts_check"
        CHECK (
            ("unitPrice" IS NULL OR "unitPrice" >= 0) AND
            ("subtotal" IS NULL OR "subtotal" >= 0) AND
            ("discountAmount" IS NULL OR "discountAmount" >= 0) AND
            ("finalAmount" IS NULL OR "finalAmount" >= 0)
        );
    END IF;
END $$;

-- 4. Create Partial Unique Index: Exactly One Active Phase Per Festival Pass
CREATE UNIQUE INDEX IF NOT EXISTS "PassPricingPhase_passId_active_unique_idx"
ON "PassPricingPhase"("passId")
WHERE "isActive" = true;

-- 5. Create Performance & Foreign Key Indexes
CREATE INDEX IF NOT EXISTS "PassPricingPhase_passId_isActive_idx" ON "PassPricingPhase"("passId", "isActive");
CREATE INDEX IF NOT EXISTS "PassPricingPhase_isActive_idx" ON "PassPricingPhase"("isActive");
CREATE INDEX IF NOT EXISTS "PassPurchase_pricingPhaseId_idx" ON "PassPurchase"("pricingPhaseId");

-- 6. Add Foreign Key Constraints with Referential Protection
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PassPricingPhase_passId_fkey'
    ) THEN
        ALTER TABLE "PassPricingPhase" ADD CONSTRAINT "PassPricingPhase_passId_fkey"
        FOREIGN KEY ("passId") REFERENCES "Pass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PassPurchase_pricingPhaseId_fkey'
    ) THEN
        ALTER TABLE "PassPurchase" ADD CONSTRAINT "PassPurchase_pricingPhaseId_fkey"
        FOREIGN KEY ("pricingPhaseId") REFERENCES "PassPricingPhase"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
