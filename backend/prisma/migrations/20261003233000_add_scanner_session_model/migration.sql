-- CreateTable
CREATE TABLE IF NOT EXISTS "ScannerSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scannerId" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastHeartbeat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScannerSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ScannerSession_userId_key" ON "ScannerSession"("userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ScannerSession_scannerId_key" ON "ScannerSession"("scannerId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ScannerSession_scannerId_idx" ON "ScannerSession"("scannerId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ScannerSession_expiresAt_idx" ON "ScannerSession"("expiresAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ScannerSession_isActive_idx" ON "ScannerSession"("isActive");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ScannerSession_userId_fkey'
    ) THEN
        ALTER TABLE "ScannerSession" ADD CONSTRAINT "ScannerSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
