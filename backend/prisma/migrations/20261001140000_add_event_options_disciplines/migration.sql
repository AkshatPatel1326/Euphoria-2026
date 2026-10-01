-- AlterTable
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "allowMultipleOptions" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE IF NOT EXISTS "EventOption" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "RegistrationOption" (
    "id" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegistrationOption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EventOption_eventId_idx" ON "EventOption"("eventId");
CREATE INDEX IF NOT EXISTS "EventOption_isActive_idx" ON "EventOption"("isActive");
CREATE INDEX IF NOT EXISTS "EventOption_displayOrder_idx" ON "EventOption"("displayOrder");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RegistrationOption_registrationId_idx" ON "RegistrationOption"("registrationId");
CREATE INDEX IF NOT EXISTS "RegistrationOption_optionId_idx" ON "RegistrationOption"("optionId");
CREATE UNIQUE INDEX IF NOT EXISTS "RegistrationOption_registrationId_optionId_key" ON "RegistrationOption"("registrationId", "optionId");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'EventOption_eventId_fkey'
    ) THEN
        ALTER TABLE "EventOption" ADD CONSTRAINT "EventOption_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'RegistrationOption_registrationId_fkey'
    ) THEN
        ALTER TABLE "RegistrationOption" ADD CONSTRAINT "RegistrationOption_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'RegistrationOption_optionId_fkey'
    ) THEN
        ALTER TABLE "RegistrationOption" ADD CONSTRAINT "RegistrationOption_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "EventOption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;
