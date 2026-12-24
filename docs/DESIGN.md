# StockRoom Design Document (Week 1)

**Project:** StockRoom Phase 1 – Inventory Core (LogicVeda internship, simulated client: Zenmark Digital)  
**Status:** Draft for mentor/client approval  
**Scope:** Company-scoped schema and immutable movement ledger

## 1. Purpose

StockRoom tracks physical inventory units (phones, laptops, televisions) across company locations. Every unit is identified by a serial number/IMEI, exists in one place and one state at a time, and has a permanent movement history.

## 2. Main Tables (one line each)

| Table (design name) | Implementation model | One-line purpose |
|---|---|---|
| companies | `Organisation` | Tenant/company record; all business data is scoped to a company. |
| sites | `Site` | A physical site/campus belonging to a company (groups locations). |
| locations | `Location` | A stock-holding point within a company/site (warehouse, store, or service centre). |
| staff | `User` + `StaffRole` | People who access the system (`User`) and their company-defined role/job (`StaffRole`). |
| items | `Product` + `ItemVariant` + `Unit` | Product catalog (`Product`), optional variant (`ItemVariant`), and each physical tracked unit/serial (`Unit`). |
| movements | `LedgerEntry` (+ `Receiving`/`Transfer` refs) | Immutable append-only record of every unit movement/state change (the movement ledger). |

Supporting operational tables: `Receiving` (inward delivery), `Transfer`/`TransferItem` (dispatch/receive between locations), `CountSession` (physical count), `ImportJob` (CSV load job/report).

## 3. Company-Scoped Schema (Multi-Tenant)

**Rule:** Every business row belongs to exactly one company (`organisationId`). Users may only read/write data for their own company.

- Tenant key: `organisationId` is present on company-owned tables (`Site`, `Location`, `User/StaffRole`, `Product`, `ItemVariant`, `Unit`, `Receiving`, `Transfer`, `CountSession`, `ImportJob`, `LedgerEntry`).
- API enforcement: authenticated requests resolve the current user’s `organisationId`; all queries filter by `organisationId`.
- DB uniqueness is company-scoped where appropriate:
  - `Site`: unique (`organisationId`, `code`)
  - `Location`: unique (`organisationId`, `code`)
  - `Product`: unique (`organisationId`, `sku`)
  - `ItemVariant`: unique (`organisationId`, `code`)
  - `Unit`: unique (`organisationId`, `identifier`)  (same serial can exist only once per company)
  - `StaffRole`: unique (`organisationId`, `code`)
- Cross-company access is denied (e.g., another company cannot read a unit/ledger by ID). This is covered by the tenant test.

## 4. Immutable Movement Ledger (Append-Only)

**Rule:** The movement ledger is the permanent history of stock. Ledger rows are never edited or deleted.

- Table: `LedgerEntry` (movement ledger).
- Each entry records: company, unit, identifier, movement type, from/to location, from/to state, reference (`refType/refId`), note, actor, timestamp (`createdAt`).
- Movement types: `RECEIVED`, `IMPORTED`, `TRANSFER_DISPATCHED`, `TRANSFER_RECEIVED`, `TRANSFER_CANCELLED`, `FAULT_REPORTED`, `SOLD`, `COUNT_MISSING`.
- Append-only enforcement:
  - Application writes ledger rows only via insert (`writeLedger` / create).
  - Database trigger/policy blocks `UPDATE` and `DELETE` on `LedgerEntry` (`ensureLedgerImmutable` / DB guard), so even direct DB changes are rejected.
- Current state lives on `Unit` (`state`, `locationId`); history lives in `LedgerEntry`. The unit’s current state must match the result of its ledgered movements.

## 5. Core Inventory Rules (enforced by design)

- A physical unit is tracked by unique identifier (serial/IMEI) per company.
- A unit is in one place and one state at a time (`Unit.locationId`, `Unit.state`; transfers move through `IN_TRANSIT`).
- Demo units cannot be sold as new (sale type checked against unit kind).
- Faulty units are sent to a service centre; receipt at service centre sets `AT_SERVICE_CENTRE`; return transfer restores to `IN_STOCK` at destination warehouse/store.
- Sold/in-transit units cannot be dispatched/sold incorrectly.
- Imports are validated row-by-row; invalid rows are reported (not silently dropped). Re-running an import is idempotent (no duplicate units, same result).

## 6. Schema Relationships (summary)

- `Organisation` 1—N `Site`, `Location`, `User`, `StaffRole`, `Product`, `Unit`, `LedgerEntry`, `Receiving`, `Transfer`, `CountSession`, `ImportJob`.
- `Site` 1—N `Location` (optional link).
- `Product` 1—N `Unit`; `Product` 1—N `ItemVariant`.
- `Unit` 1—N `LedgerEntry` (ledger history for that unit).
- `Receiving` 1—N `Unit` (received units reference receiving).
- `Transfer` 1—N `TransferItem` N—1 `Unit`.

## 7. Approval

- [ ] Shared with mentor/client
- [ ] Reviewed
- [ ] Approved by day 7 (confirmed in writing in Team Workspace)

**Approval record (to fill):**
- Shared on:
- Shared with:
- Approved by:
- Approved on:
- Confirmation link/message (Team Workspace):
