/*
  Warnings:

  - A unique constraint covering the columns `[organisationId,id]` on the table `Location` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[organisationId,id]` on the table `Product` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[organisationId,id]` on the table `StockMovement` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[organisationId,id]` on the table `User` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_actorId_fkey";

-- DropForeignKey
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_correctionOfId_fkey";

-- DropForeignKey
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_locationId_fkey";

-- DropForeignKey
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_productId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "Location_organisationId_id_key" ON "Location"("organisationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Product_organisationId_id_key" ON "Product"("organisationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_organisationId_id_key" ON "StockMovement"("organisationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "User_organisationId_id_key" ON "User"("organisationId", "id");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organisationId_productId_fkey" FOREIGN KEY ("organisationId", "productId") REFERENCES "Product"("organisationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organisationId_locationId_fkey" FOREIGN KEY ("organisationId", "locationId") REFERENCES "Location"("organisationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organisationId_actorId_fkey" FOREIGN KEY ("organisationId", "actorId") REFERENCES "User"("organisationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organisationId_correctionOfId_fkey" FOREIGN KEY ("organisationId", "correctionOfId") REFERENCES "StockMovement"("organisationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
