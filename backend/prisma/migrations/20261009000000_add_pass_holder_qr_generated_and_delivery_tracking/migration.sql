-- CreateEnum (Idempotent)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'QrDeliveryStatus') THEN
        CREATE TYPE "QrDeliveryStatus" AS ENUM ('UNKNOWN', 'NOT_SENT', 'SENT', 'FAILED');
    END IF;
END $$;

-- AlterTable Event
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "variants" JSONB;

-- AlterTable Registration
ALTER TABLE "Registration" ADD COLUMN IF NOT EXISTS "qrEmailStatus" "QrDeliveryStatus" DEFAULT 'NOT_SENT';
ALTER TABLE "Registration" ADD COLUMN IF NOT EXISTS "qrEmailSendCount" INTEGER DEFAULT 0;
ALTER TABLE "Registration" ADD COLUMN IF NOT EXISTS "qrEmailMessageId" TEXT;

-- AlterTable PassHolder
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "qrGeneratedAt" TIMESTAMP(3);
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "qrDeliveryMethod" TEXT;
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "qrDeliveryLogs" JSONB;
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "qrEmailStatus" "QrDeliveryStatus" DEFAULT 'NOT_SENT';
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "qrEmailSendCount" INTEGER DEFAULT 0;
ALTER TABLE "PassHolder" ADD COLUMN IF NOT EXISTS "qrEmailMessageId" TEXT;
