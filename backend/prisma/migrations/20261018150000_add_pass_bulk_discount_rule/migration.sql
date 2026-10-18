-- =============================================================================
-- Migration: 20261018150000_add_pass_bulk_discount_rule
-- Dialect: PostgreSQL 11+
-- Integrity: Configurable Bulk Pass Discount Rule
-- =============================================================================

CREATE TABLE IF NOT EXISTS "PassBulkDiscountRule" (
    "id" TEXT NOT NULL DEFAULT 'active_bulk_discount',
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "minQuantity" INTEGER NOT NULL DEFAULT 10,
    "discountPercentage" NUMERIC(5, 2) NOT NULL DEFAULT 0,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PassBulkDiscountRule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PassBulkDiscountRule_minQuantity_check" CHECK ("minQuantity" >= 2 AND "minQuantity" <= 10),
    CONSTRAINT "PassBulkDiscountRule_discountPercentage_check" CHECK ("discountPercentage" >= 0 AND "discountPercentage" <= 90)
);
