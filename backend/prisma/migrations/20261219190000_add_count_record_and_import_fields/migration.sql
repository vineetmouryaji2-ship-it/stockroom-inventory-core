-- Create CountRecordStatus enum
CREATE TYPE "CountRecordStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'NO_DIFFERENCE'
);

-- Add missing ImportJob columns
ALTER TABLE "ImportJob"
ADD COLUMN "correctedRows" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "skippedRows" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "report" JSONB;

-- Create CountRecord table
CREATE TABLE "CountRecord" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "countSessionId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "identifier" TEXT,
    "countedQuantity" INTEGER NOT NULL,
    "systemQuantity" INTEGER NOT NULL,
    "difference" INTEGER NOT NULL,
    "status" "CountRecordStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),
    "unitId" TEXT,

    CONSTRAINT "CountRecord_pkey" PRIMARY KEY ("id")
);

-- Create indexes
CREATE INDEX "CountRecord_organisationId_idx"
ON "CountRecord"("organisationId");

CREATE INDEX "CountRecord_countSessionId_idx"
ON "CountRecord"("countSessionId");

-- Create foreign keys
ALTER TABLE "CountRecord"
ADD CONSTRAINT "CountRecord_organisationId_fkey"
FOREIGN KEY ("organisationId")
REFERENCES "Organisation"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CountRecord"
ADD CONSTRAINT "CountRecord_countSessionId_fkey"
FOREIGN KEY ("countSessionId")
REFERENCES "CountSession"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CountRecord"
ADD CONSTRAINT "CountRecord_unitId_fkey"
FOREIGN KEY ("unitId")
REFERENCES "Unit"("id")
ON DELETE SET NULL ON UPDATE CASCADE;