// Pure business rules for unit state changes. No database access here, so they are easy to test.
export type UnitState = 'IN_STOCK' | 'FAULTY' | 'AT_SERVICE_CENTRE' | 'IN_TRANSIT' | 'SOLD';
export type UnitKind = 'NEW' | 'DEMO';
export type LocationType = 'WAREHOUSE' | 'STORE' | 'SERVICE_CENTRE';
export type SaleType = 'NEW' | 'DEMO';

// Returns an error message, or null when the unit may be dispatched to a location of this type.
export function canDispatch(state: UnitState, destination: LocationType): string | null {
  switch (state) {
    case 'IN_STOCK':
      return destination === 'SERVICE_CENTRE' ? 'Only faulty units can be sent to a service centre' : null;
    case 'FAULTY':
      return destination === 'SERVICE_CENTRE' ? null : 'Faulty units can only be transferred to a service centre';
    case 'AT_SERVICE_CENTRE':
      return destination === 'SERVICE_CENTRE' ? 'Units at a service centre can only return to a warehouse or store' : null;
    case 'IN_TRANSIT':
      return 'Unit is already in transit';
    case 'SOLD':
      return 'Sold units cannot be moved';
  }
}

export function stateAfterReceipt(destination: LocationType): UnitState {
  return destination === 'SERVICE_CENTRE' ? 'AT_SERVICE_CENTRE' : 'IN_STOCK';
}

export function receivingState(damaged: boolean): UnitState {
  return damaged ? 'FAULTY' : 'IN_STOCK';
}

export function canReportFault(state: UnitState): string | null {
  return state === 'IN_STOCK' ? null : `Only units that are in stock can be reported faulty (current state: ${state})`;
}

export function canSell(state: UnitState, kind: UnitKind, saleType: SaleType): string | null {
  if (state !== 'IN_STOCK') return `Only units that are in stock can be sold (current state: ${state})`;
  if (kind === 'DEMO' && saleType === 'NEW') return 'Demo units cannot be sold as new';
  return null;
}

export function normaliseIdentifier(value: string): string {
  return value.trim().toUpperCase();
}

export function findDuplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const v of values) (seen.has(v) ? dup : seen).add(v);
  return [...dup];
}
