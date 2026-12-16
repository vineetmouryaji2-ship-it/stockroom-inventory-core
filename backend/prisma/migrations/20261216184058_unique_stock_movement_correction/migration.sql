/*
  Warnings:

  - A unique constraint covering the columns `[correctionOfId]` on the table `StockMovement` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "StockMovement_correctionOfId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_correctionOfId_key" ON "StockMovement"("correctionOfId");
