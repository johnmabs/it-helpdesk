-- CreateEnum
CREATE TYPE "FileDeletionJobStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED');

-- CreateTable
CREATE TABLE "FileDeletionJob" (
    "id" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "status" "FileDeletionJobStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMPTZ(3),
    "lockedBy" TEXT,
    "processedAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FileDeletionJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FileDeletionJob_status_availableAt_idx" ON "FileDeletionJob"("status", "availableAt");

-- CreateIndex
CREATE INDEX "FileDeletionJob_status_lockedAt_idx" ON "FileDeletionJob"("status", "lockedAt");
