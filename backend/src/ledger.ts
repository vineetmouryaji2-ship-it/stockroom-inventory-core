import type { LedgerEntry, LedgerType, Prisma, UnitState } from '@prisma/client';
import { emitStockChanged, emitToOrg } from './realtime';

export type LedgerInput = {
  organisationId: string;
  unitId: string;
  identifier: string;
  type: LedgerType;
  fromLocationId?: string | null;
  toLocationId?: string | null;
  fromState?: UnitState | null;
  toState?: UnitState | null;
  refType?: string;
  refId?: string;
  note?: string;
  actorId?: string;
};

// The only way ledger rows are created. There is no update or delete path anywhere in the API.
export function writeLedger(tx: Prisma.TransactionClient, entry: LedgerInput): Promise<LedgerEntry> {
  return tx.ledgerEntry.create({ data: { ...entry } });
}

export function publishLedger(organisationId: string, entries: LedgerEntry[]) {
  if (!entries.length) return;
  emitToOrg(organisationId, 'ledger:new', entries.slice(-100));
  emitStockChanged(organisationId, entries[entries.length - 1].type);
}
