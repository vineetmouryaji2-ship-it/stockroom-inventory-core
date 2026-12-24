
import { prisma } from './db';

// Makes the serial-device ledger append-only.
export async function ensureLedgerImmutable() {
  await prisma.$executeRawUnsafe(
    `CREATE OR REPLACE FUNCTION stockroom_ledger_immutable() RETURNS trigger AS $$
     BEGIN RAISE EXCEPTION 'LedgerEntry rows are immutable'; END;
     $$ LANGUAGE plpgsql`,
  );

  await prisma.$executeRawUnsafe(
    `DROP TRIGGER IF EXISTS ledger_no_change ON "LedgerEntry"`,
  );

  await prisma.$executeRawUnsafe(
    `CREATE TRIGGER ledger_no_change BEFORE UPDATE OR DELETE ON "LedgerEntry"
     FOR EACH ROW EXECUTE FUNCTION stockroom_ledger_immutable()`,
  );
}

// Makes quantity-based stock movements append-only.
export async function ensureStockMovementImmutable() {
  await prisma.$executeRawUnsafe(
    `CREATE OR REPLACE FUNCTION stockroom_stock_movement_immutable() RETURNS trigger AS $$
     BEGIN RAISE EXCEPTION 'StockMovement rows are immutable'; END;
     $$ LANGUAGE plpgsql`,
  );

  await prisma.$executeRawUnsafe(
    `DROP TRIGGER IF EXISTS stock_movement_no_change ON "StockMovement"`,
  );

  await prisma.$executeRawUnsafe(
    `CREATE TRIGGER stock_movement_no_change BEFORE UPDATE OR DELETE ON "StockMovement"
     FOR EACH ROW EXECUTE FUNCTION stockroom_stock_movement_immutable()`,
  );
}
