-- AlterTable: Add orderSource column to PassPurchase with default 'REGULAR'
ALTER TABLE "PassPurchase" ADD COLUMN IF NOT EXISTS "orderSource" TEXT NOT NULL DEFAULT 'REGULAR';

-- CreateIndex: Index on orderSource
CREATE INDEX IF NOT EXISTS "PassPurchase_orderSource_idx" ON "PassPurchase"("orderSource");
