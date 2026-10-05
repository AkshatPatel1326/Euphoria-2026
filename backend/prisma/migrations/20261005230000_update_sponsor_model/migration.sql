-- AlterTable Sponsor
ALTER TABLE "Sponsor" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "Sponsor" ADD COLUMN IF NOT EXISTS "displayOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Sponsor" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Sponsor_isActive_idx" ON "Sponsor"("isActive");
CREATE INDEX IF NOT EXISTS "Sponsor_displayOrder_idx" ON "Sponsor"("displayOrder");
