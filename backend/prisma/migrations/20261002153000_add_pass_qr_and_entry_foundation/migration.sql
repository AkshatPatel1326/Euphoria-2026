-- AlterTable
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "ticketNumber" TEXT;
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "qrToken" TEXT;
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PassHolder_ticketNumber_key" ON "PassHolder"("ticketNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "PassHolder_qrToken_key" ON "PassHolder"("qrToken");
CREATE INDEX IF NOT EXISTS "PassHolder_isActive_idx" ON "PassHolder"("isActive");

-- CreateTable
CREATE TABLE IF NOT EXISTS "PassEntry" (
    "id" TEXT NOT NULL,
    "passHolderId" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gate" TEXT,
    "scannerId" TEXT,
    "scannedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PassEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PassEntry_passHolderId_day_key" ON "PassEntry"("passHolderId", "day");
CREATE INDEX IF NOT EXISTS "PassEntry_passHolderId_idx" ON "PassEntry"("passHolderId");
CREATE INDEX IF NOT EXISTS "PassEntry_day_idx" ON "PassEntry"("day");
CREATE INDEX IF NOT EXISTS "PassEntry_enteredAt_idx" ON "PassEntry"("enteredAt");
CREATE INDEX IF NOT EXISTS "PassEntry_gate_idx" ON "PassEntry"("gate");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PassEntry_passHolderId_fkey'
    ) THEN
        ALTER TABLE "PassEntry" ADD CONSTRAINT "PassEntry_passHolderId_fkey" FOREIGN KEY ("passHolderId") REFERENCES "PassHolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
