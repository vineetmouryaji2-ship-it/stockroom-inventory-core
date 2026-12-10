import { prisma } from './db';

// Makes the ledger append-only at database level: any UPDATE or DELETE on a ledger row is rejected.
export async function ensureLedgerImmutable() {
  await prisma.$executeRawUnsafe(
    `CREATE OR REPLACE FUNCTION stockroom_ledger_immutable() RETURNS trigger AS $$
     BEGIN RAISE EXCEPTION 'LedgerEntry rows are immutable'; END;
     $$ LANGUAGE plpgsql`,
  );
  await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ledger_no_change ON "LedgerEntry"`);
  await prisma.$executeRawUnsafe(
    `CREATE TRIGGER ledger_no_change BEFORE UPDATE OR DELETE ON "LedgerEntry"
     FOR EACH ROW EXECUTE FUNCTION stockroom_ledger_immutable()`,
  );
}
