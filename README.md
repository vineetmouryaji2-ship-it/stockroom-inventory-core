# StockRoom Phase 1: Inventory Core

Inventory tracking for phones, laptops and televisions, built for the LogicVeda internship project (simulated client: Zenmark Digital).

Every physical unit is tracked by serial number or IMEI. A unit is in one place and one state at a time, demo units cannot be sold as new, and faulty units are followed to the service centre and back.

## Stack

| Part | Technology |
|------|------------|
| Web app | React 18, TypeScript, Vite (responsive: phone, tablet, desktop) |
| API | Node.js 22, Express, TypeScript |
| Database | PostgreSQL with Prisma |
| Background jobs | Redis with BullMQ (CSV imports) |
| Live updates | Socket.io (one room per organisation) |
| DevOps | Docker Compose, GitHub Actions |

## Run it (Docker Desktop)

```powershell
docker compose up --build
```

- Web app: http://localhost:5173
- API health: http://localhost:4000/health

Stop with `Ctrl+C`, then `docker compose down`. Add `-v` to also delete the local database.

On the web app, choose **Create an organisation**. You get three starter locations: Main Warehouse (`WH-MAIN`), City Store (`STORE-1`) and Service Centre (`SC-1`).

## Try the full flow

1. **Item Master**: add a product (for example Phone, Acme, X1, SKU `ACM-X1`).
2. **Receiving**: receive a delivery of two serial numbers into Main Warehouse.
3. **Item Master**: open a unit, choose **Report fault**.
4. **Transfers**: send the faulty unit from Main Warehouse to Service Centre, then press **Receive**. The state becomes "At service centre".
5. Transfer it back to Main Warehouse and receive it. It returns to "In stock".
6. **Ledger**: the full history of that unit is listed and cannot be edited.
7. **Data Loader**: import `sample-data/stock-sample.csv`.
8. Keep **Live Updates** open in a second browser window and watch events arrive.
9. **Live stock check**: open **Overview** in two browser tabs. Post a movement (for example, receive stock) in one tab; the stock numbers in the other tab update without a refresh (`stock:changed` Socket.io event).
10. **50-parallel-entry check**: with PostgreSQL running, `npm test` in `backend` runs the test that posts 50 parallel receipts for one product and asserts stock on hand equals received minus sold movements.

## Modules

| Module | What it does |
|--------|--------------|
| Organisation | Organisation, locations (warehouse, store, service centre), team members and roles |
| Item Master | Products and individual units, fault reports, sales |
| Ledger | Permanent, read-only history of every movement |
| Receiving | Record deliveries with serial numbers / IMEIs, mark damaged units |
| Transfers | Dispatch, receive or cancel stock moves between locations |
| Counts | Physical count compared with the system, reports missing and unexpected units |
| Data Loader | CSV import with a check step, background processing and an error report |
| Live Updates | Real-time activity feed over Socket.io |

## Tests

```powershell
cd backend
npm install
npx prisma generate
npx prisma db push      # needs DATABASE_URL pointing to a PostgreSQL database
npm run typecheck
npm test
```

The tests cover the client rules, including the tenant test (one organisation cannot read another organisation's units). GitHub Actions runs them on every push.

## Run without Docker

Requires Node.js 22, PostgreSQL and Redis.

```powershell
cd backend
Copy-Item .env.example .env     # then edit DATABASE_URL and REDIS_URL
npm install
npx prisma generate
npm run start

cd ../frontend                  # second terminal
npm install
npm run dev
```

Never commit `.env` or real passwords. Change `JWT_SECRET` before any deployment.

## Project layout

```
backend/    API, Prisma schema, tests
frontend/   React web app
docs/       Team roles and assumptions
sample-data/stock-sample.csv
docker-compose.yml
.github/workflows/ci.yml
```

See `docs/ASSUMPTIONS.md` for the design decisions that still need mentor or client confirmation.
