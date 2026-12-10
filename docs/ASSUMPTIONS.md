# Assumptions to confirm with the mentor / client

The client rule from the LogicVeda dashboard is implemented exactly:

- Phones, laptops and televisions are tracked unit by unit by serial number or IMEI.
- A unit can be in only one place and in only one state at a time.
- Demo units cannot be sold as new.
- Faulty units are followed to the service centre and back.

Everything below is a design decision made to turn that rule into working software. Please confirm or correct each one.

| # | Assumption | Where it lives |
|---|------------|----------------|
| 1 | Unit states are: In stock, Faulty, At service centre, In transit, Sold. | `backend/src/rules.ts` |
| 2 | A unit is either New or Demo (kind). Kind never changes. A Demo unit can only be sold as Demo. | `rules.ts`, `routes/items.ts` |
| 3 | Faulty units can only be transferred to a service centre. Units at a service centre can only return to a warehouse or store, and come back as In stock. | `rules.ts` |
| 4 | A unit in transit has no location. It gets a location when the destination receives the transfer. | `routes/transfers.ts` |
| 5 | Serial number / IMEI is unique per organisation and is stored in upper case. | `prisma/schema.prisma` |
| 6 | New stock cannot be received into a service centre. A delivery can mark units as damaged on arrival (they become Faulty). | `routes/receiving.ts` |
| 7 | The ledger is append-only. A database trigger rejects UPDATE and DELETE on ledger rows. | `src/bootstrap.ts` |
| 8 | A physical count reports missing and unexpected units. Missing units are written to the ledger. Unit states are never changed automatically by a count. | `routes/counts.ts` |
| 9 | CSV import: valid rows are imported, invalid rows are reported with a row number and reason. Duplicates are rejected. | `src/importer.ts` |
| 10 | Roles: Admin (setup, products, locations, users, imports) and Staff (daily stock work). | `src/auth.ts` |
| 11 | Each organisation is isolated. Every query filters by the organisation in the login token, and live updates use one room per organisation. | all routes, `src/realtime.ts` |
| 12 | The three starter locations created at sign-up (Main Warehouse, City Store, Service Centre) are only a convenience. | `routes/auth.ts` |

Not built yet (needs client decisions): approval workflows, partial transfers, count adjustments that change unit states, password reset, audit export.
