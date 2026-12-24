export type Role = 'ADMIN' | 'STAFF';
export type User = { id: string; organisationId: string; role: Role; name: string; email: string };
export type LocationType = 'WAREHOUSE' | 'STORE' | 'SERVICE_CENTRE';
export type Location = { id: string; name: string; code: string; type: LocationType; active: boolean };
export type Category = 'PHONE' | 'LAPTOP' | 'TELEVISION';
export type Product = { id: string; category: Category; brand: string; model: string; sku: string };
export type UnitState = 'IN_STOCK' | 'FAULTY' | 'AT_SERVICE_CENTRE' | 'IN_TRANSIT' | 'SOLD';
export type Unit = {
  id: string;
  identifier: string;
  kind: 'NEW' | 'DEMO';
  state: UnitState;
  locationId: string | null;
  product: Product;
  updatedAt: string;
};
export type LedgerEntry = {
  id: string;
  identifier: string;
  type: string;
  fromLocationId: string | null;
  toLocationId: string | null;
  fromState: UnitState | null;
  toState: UnitState | null;
  note: string;
  createdAt: string;
};
export type UnitDetail = Unit & { history: LedgerEntry[] };
export type Transfer = {
  id: string;
  fromLocationId: string;
  toLocationId: string;
  status: 'DISPATCHED' | 'RECEIVED' | 'CANCELLED';
  createdAt: string;
  _count: { items: number };
};
export type Receiving = { id: string; locationId: string; reference: string; supplier: string; createdAt: string; _count: { units: number } };
export type CountResult = {
  expected: number;
  scanned: number;
  matched: number;
  missing: { identifier: string; state: UnitState }[];
  unexpected: { identifier: string; reason: string; state?: UnitState; recordedLocationId?: string | null }[];
};
export type CountRecord = {
  id: string;
  itemId: string;
  siteId: string;
  countedQuantity: number;
  systemQuantity: number;
  difference: number;
  status: 'PENDING' | 'APPROVED' | 'NO_DIFFERENCE';
  approvedAt?: string | null;
};
export type CountSession = {
  id: string;
  locationId: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'APPROVED' | 'COMPLETED';
  scanned: string[];
  result: CountResult | null;
  createdAt: string;
  completedAt?: string | null;
  approvedAt?: string | null;
  records?: CountRecord[];
};
export type ImportError = { row: number; identifier?: string; message: string };
export type ImportRowReport = { row: number; identifier: string; status: 'loaded' | 'corrected' | 'skipped'; message: string };
export type ImportJob = {
  id: string;
  fileName: string;
  status: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
  totalRows: number;
  importedRows: number;
  correctedRows: number;
  skippedRows: number;
  errorRows: number;
  errors: ImportError[] | null;
  report: ImportRowReport[] | null;
  createdAt: string;
  finishedAt?: string | null;
};
export type Summary = {
  byState: { state: UnitState; count: number }[];
  byLocation: { locationId: string; name: string; type: LocationType; count: number }[];
  recent: LedgerEntry[];
};
export type LiveEvent = { id: number; at: string; text: string };
export type Org = { id: string; name: string };
export type OrgUser = { id: string; name: string; email: string; role: Role; active: boolean; createdAt: string };

export type PurchaseOrderItem = {
  id: string;
  productId: string;
  orderedQuantity: number;
  receivedQuantity: number;
  product: Product;
};
export type PurchaseOrder = {
  id: string;
  reference: string;
  supplier: string;
  status: 'OPEN' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
  items: PurchaseOrderItem[];
};