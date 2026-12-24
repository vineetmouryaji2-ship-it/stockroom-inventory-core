import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  ensureLedgerImmutable,
  ensureStockMovementImmutable,
} from '../src/bootstrap';
import { prisma } from '../src/db';

// These tests need a PostgreSQL database (DATABASE_URL) with the schema pushed. Redis is not needed.
const app = createApp();
const run = Boolean(process.env.DATABASE_URL);
const stamp = Date.now();

type Session = { token: string; locations: Record<string, string> };

async function signUp(label: string): Promise<Session> {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ organisationName: `Org ${label} ${stamp}`, name: `Admin ${label}`, email: `${label}-${stamp}@example.com`, password: 'password123' });
  expect(res.status).toBe(201);
  const token = res.body.token as string;
  const locs = await request(app).get('/api/organisation/locations').set('Authorization', `Bearer ${token}`);
  const locations: Record<string, string> = {};
  for (const l of locs.body) locations[l.code] = l.id;
  return { token, locations };
}

const auth = (s: Session) => ({ Authorization: `Bearer ${s.token}` });

async function stockOnHand(s: Session, productId: string) {
  // Stock on hand = number of units of this product that still exist (not sold).
  // The product is unique per organisation, so counting by productId is tenant-safe here.
  void s;
  return prisma.unit.count({ where: { productId, state: { not: 'SOLD' } } });
}

async function newProduct(s: Session, sku: string) {
  const res = await request(app).post('/api/items/products').set(auth(s)).send({ category: 'PHONE', brand: 'Acme', model: 'X1', sku });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

async function receive(s: Session, productId: string, identifier: string, extra: object = {}) {
  return request(app)
    .post('/api/receiving')
    .set(auth(s))
    .send({ locationId: s.locations['WH-MAIN'], reference: `DN-${identifier}`, items: [{ productId, identifier, ...extra }] });
}

async function unitByIdentifier(s: Session, identifier: string) {
  const res = await request(app).get(`/api/items/units?q=${identifier}`).set(auth(s));
  return res.body[0];
}

describe.skipIf(!run)('StockRoom API', () => {
  let a: Session;
  let b: Session;
 beforeAll(async () => {
  await ensureLedgerImmutable();
  await ensureStockMovementImmutable();

  a = await signUp('a');
  b = await signUp('b');
});

  it('tenant test: one organisation cannot read another organisation\'s units', async () => {
    const product = await newProduct(a, 'TEN-1');
    expect((await receive(a, product, `TENANT${stamp}`)).status).toBe(201);
    const unitA = await unitByIdentifier(a, `TENANT${stamp}`);
    expect(unitA).toBeTruthy();

    const listB = await request(app).get('/api/items/units').set(auth(b));
    expect(listB.body.some((u: { identifier: string }) => u.identifier === `TENANT${stamp}`)).toBe(false);
    expect((await request(app).get(`/api/items/units/${unitA.id}`).set(auth(b))).status).toBe(404);
    expect((await request(app).get('/api/ledger').set(auth(b))).body.items).toHaveLength(0);
  });

  it('rejects requests without a token', async () => {
    expect((await request(app).get('/api/items/units')).status).toBe(401);
  });

  it('refuses to sell a demo unit as new', async () => {
    const product = await newProduct(a, 'DEMO-1');
    await receive(a, product, `DEMO${stamp}`, { kind: 'DEMO' });
    const unit = await unitByIdentifier(a, `DEMO${stamp}`);
    const asNew = await request(app).post(`/api/items/units/${unit.id}/sell`).set(auth(a)).send({ saleType: 'NEW' });
    expect(asNew.status).toBe(422);
    const asDemo = await request(app).post(`/api/items/units/${unit.id}/sell`).set(auth(a)).send({ saleType: 'DEMO' });
    expect(asDemo.status).toBe(200);
    expect(asDemo.body.state).toBe('SOLD');
  });

  it('rejects a duplicate serial number / IMEI', async () => {
    const product = await newProduct(a, 'DUP-1');
    expect((await receive(a, product, `DUP${stamp}`)).status).toBe(201);
    expect((await receive(a, product, `DUP${stamp}`)).status).toBe(409);
  });

  it('follows a faulty unit to the service centre and back, and a unit is never in two places', async () => {
    const product = await newProduct(a, 'FAULT-1');
    const id = `FAULT${stamp}`;
    await receive(a, product, id);
    const unit = await unitByIdentifier(a, id);

    expect((await request(app).post(`/api/items/units/${unit.id}/report-fault`).set(auth(a)).send({ note: 'Cracked screen' })).status).toBe(200);

    const toStore = await request(app).post('/api/transfers').set(auth(a)).send({ fromLocationId: a.locations['WH-MAIN'], toLocationId: a.locations['STORE-1'], identifiers: [id] });
    expect(toStore.status).toBe(422);

    const out = await request(app).post('/api/transfers').set(auth(a)).send({ fromLocationId: a.locations['WH-MAIN'], toLocationId: a.locations['SC-1'], identifiers: [id] });
    expect(out.status).toBe(201);
    expect((await unitByIdentifier(a, id)).state).toBe('IN_TRANSIT');

    // Already in transit: cannot be dispatched again from the warehouse.
    const again = await request(app).post('/api/transfers').set(auth(a)).send({ fromLocationId: a.locations['WH-MAIN'], toLocationId: a.locations['SC-1'], identifiers: [id] });
    expect(again.status).toBe(422);

    expect((await request(app).post(`/api/transfers/${out.body.id}/receive`).set(auth(a))).status).toBe(200);
    expect((await unitByIdentifier(a, id)).state).toBe('AT_SERVICE_CENTRE');

    const back = await request(app).post('/api/transfers').set(auth(a)).send({ fromLocationId: a.locations['SC-1'], toLocationId: a.locations['WH-MAIN'], identifiers: [id] });
    expect(back.status).toBe(201);
    expect((await request(app).post(`/api/transfers/${back.body.id}/receive`).set(auth(a))).status).toBe(200);
    const final = await unitByIdentifier(a, id);
    expect(final.state).toBe('IN_STOCK');
    expect(final.locationId).toBe(a.locations['WH-MAIN']);

    const detail = await request(app).get(`/api/items/units/${unit.id}`).set(auth(a));
    expect(detail.body.history.map((h: { type: string }) => h.type)).toEqual([
      'RECEIVED',
      'FAULT_REPORTED',
      'TRANSFER_DISPATCHED',
      'TRANSFER_RECEIVED',
      'TRANSFER_DISPATCHED',
      'TRANSFER_RECEIVED',
    ]);
  });

  it('compares a physical count with the system and reports missing units', async () => {
    const product = await newProduct(a, 'COUNT-1');
    await receive(a, product, `COUNTA${stamp}`);
    await receive(a, product, `COUNTB${stamp}`);
    const session = await request(app).post('/api/counts').set(auth(a)).send({ locationId: a.locations['WH-MAIN'] });
    expect(session.status).toBe(201);
    await request(app).post(`/api/counts/${session.body.id}/scan`).set(auth(a)).send({ identifiers: [`counta${stamp}`, `NOSUCH${stamp}`] });
    const done = await request(app).post(`/api/counts/${session.body.id}/complete`).set(auth(a));
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('PENDING_APPROVAL');
    const missing = done.body.result.missing.map((m: { identifier: string }) => m.identifier);
    expect(missing).toContain(`COUNTB${stamp}`);
    expect(missing).not.toContain(`COUNTA${stamp}`);
    expect(done.body.result.unexpected[0].reason).toBe('UNKNOWN');

    // Difference creates pending records, but no adjustment in the ledger yet.
    const records = await prisma.countRecord.findMany({ where: { countSessionId: session.body.id } });
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((r) => r.status === 'PENDING')).toBe(true);
    expect(await prisma.ledgerEntry.count({ where: { refType: 'COUNT', refId: session.body.id } })).toBe(0);

    // Approval creates the adjustment movement in the ledger.
    const approved = await request(app).post(`/api/counts/${session.body.id}/approve`).set(auth(a)).send({});
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('APPROVED');
    const adjustments = await prisma.ledgerEntry.findMany({ where: { refType: 'COUNT', refId: session.body.id, type: 'COUNT_ADJUSTMENT' } });
    expect(adjustments.length).toBeGreaterThan(0);
    expect((await prisma.countRecord.findMany({ where: { countSessionId: session.body.id } })).every((r) => r.status === 'APPROVED')).toBe(true);
  });

  it('a count with no difference needs no approval and creates no adjustment', async () => {
    const product = await newProduct(a, 'COUNT-OK');
    const identifier = `COUNTOK${stamp}`;
    await receive(a, product, identifier);
    const session = await request(app).post('/api/counts').set(auth(a)).send({ locationId: a.locations['WH-MAIN'] });
    expect(session.status).toBe(201);
    const unitsAtLocation = await prisma.unit.findMany({
      where: { locationId: a.locations['WH-MAIN'] },
      select: { identifier: true },
    });
    await request(app).post(`/api/counts/${session.body.id}/scan`).set(auth(a)).send({
      identifiers: unitsAtLocation.map((unit) => unit.identifier),
    });
    const done = await request(app).post(`/api/counts/${session.body.id}/complete`).set(auth(a));
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('COMPLETED');
    expect(await prisma.countRecord.count({ where: { countSessionId: session.body.id } })).toBe(0);
    expect(await prisma.ledgerEntry.count({ where: { refType: 'COUNT', refId: session.body.id, type: 'COUNT_ADJUSTMENT' } })).toBe(0);
  });

  it('50 parallel receipts on one item leave stock equal to the sum of its movements', async () => {
    const productId = await newProduct(a, `PARALLEL-${stamp}`);
    const count = 50;
    const requests = Array.from({ length: count }, (_, i) =>
      receive(a, productId, `PAR${stamp}-${String(i).padStart(3, '0')}`),
    );
    const responses = await Promise.all(requests);
    expect(responses.every((r) => r.status === 201)).toBe(true);

    const stock = await stockOnHand(a, productId);
    const received = await prisma.ledgerEntry.count({
      where: { unit: { productId }, type: 'RECEIVED' },
    });
    const sold = await prisma.ledgerEntry.count({
      where: { unit: { productId }, type: 'SOLD' },
    });
    expect(stock).toBe(count);
    expect(received - sold).toBe(count); // stock on hand equals sum of movements
    expect(stock).toBe(received - sold);
  });

  it('ledger rows cannot be changed or deleted, even directly in the database', async () => {
    const entry = await prisma.ledgerEntry.findFirstOrThrow();
    await expect(prisma.ledgerEntry.update({ where: { id: entry.id }, data: { note: 'tampered' } })).rejects.toThrow();
    await expect(prisma.ledgerEntry.delete({ where: { id: entry.id } })).rejects.toThrow();
    });
  it('creates stock movements and calculates stock-on-hand from their sum', async () => {
    const product = await newProduct(a, 'MOVEMENT-1');

    const stockIn = await request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId: a.locations['WH-MAIN'],
        quantity: 20,
      });

    expect(stockIn.status).toBe(201);
    expect(stockIn.body.actorId).toBeTruthy();
    expect(stockIn.body.createdAt).toBeTruthy();

    const stockOut = await request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId: a.locations['WH-MAIN'],
        quantity: -5,
      });

    expect(stockOut.status).toBe(201);

    const balance = await request(app)
      .get(`/api/movements/stock-on-hand?productId=${product}`)
      .set(auth(a));

    expect(balance.status).toBe(200);
    expect(balance.body.items).toHaveLength(1);
    expect(balance.body.items[0].quantityOnHand).toBe(15);
  });


  it('does not allow one organisation to read another organisation movements', async () => {
    const product = await newProduct(a, 'MOVEMENT-TENANT-1');

    const created = await request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId: a.locations['WH-MAIN'],
        quantity: 10,
      });

    expect(created.status).toBe(201);

    const otherOrganisation = await request(app)
      .get('/api/movements')
      .set(auth(b));

    expect(otherOrganisation.status).toBe(200);
    expect(
      otherOrganisation.body.items.some(
        (movement: { id: string }) => movement.id === created.body.id,
      ),
    ).toBe(false);
  });

  it('rejects update and delete requests for stock movements', async () => {
    const product = await newProduct(a, 'MOVEMENT-IMMUTABLE-1');

    const created = await request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId: a.locations['WH-MAIN'],
        quantity: 8,
      });

    expect(created.status).toBe(201);

    const id = created.body.id;

    expect(
      (await request(app).put(`/api/movements/${id}`).set(auth(a)).send({ quantity: 100 })).status,
    ).toBe(405);

    expect(
      (await request(app).patch(`/api/movements/${id}`).set(auth(a)).send({ quantity: 100 })).status,
    ).toBe(405);

    expect(
      (await request(app).delete(`/api/movements/${id}`).set(auth(a))).status,
    ).toBe(405);

    const unchanged = await prisma.stockMovement.findUniqueOrThrow({
      where: { id },
    });

    expect(unchanged.quantity).toBe(8);

    await expect(
      prisma.stockMovement.update({
        where: { id },
        data: { quantity: 100 },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.stockMovement.delete({
        where: { id },
      }),
    ).rejects.toThrow();
  });


  it('rejects a movement using another organisation product', async () => {
    const product = await newProduct(b, 'MOVEMENT-CROSS-ORG-1');

    const response = await request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId: a.locations['WH-MAIN'],
        quantity: 5,
      });

    expect(response.status).toBe(404);
  });

  it('records corrections without changing the original and rejects duplicate corrections', async () => {
    const product = await newProduct(a, 'MOVEMENT-CORRECTION-1');
    const locationId = a.locations['WH-MAIN'];

    const original = await request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId,
        quantity: 20,
      });

    expect(original.status).toBe(201);

    const correction = await request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId,
        quantity: -20,
        correctionOfId: original.body.id,
      });

    expect(correction.status).toBe(201);
    expect(correction.body.correctionOfId).toBe(original.body.id);

    const unchangedOriginal = await prisma.stockMovement.findUniqueOrThrow({
      where: { id: original.body.id },
    });

    expect(unchangedOriginal.quantity).toBe(20);

    const duplicateCorrection = await request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId,
        quantity: -20,
        correctionOfId: original.body.id,
      });

    expect(duplicateCorrection.status).toBe(409);

    const balance = await request(app)
      .get(`/api/movements/stock-on-hand?productId=${product}`)
      .set(auth(a));

    expect(balance.status).toBe(200);
    expect(balance.body.items[0].quantityOnHand).toBe(0);
  });
  it('allows only one correction when two requests arrive simultaneously', async () => {
  const product = await newProduct(a, 'MOVEMENT-CONCURRENT-CORRECTION');
  const locationId = a.locations['WH-MAIN'];

  // Create the original movement.
  const original = await request(app)
    .post('/api/movements')
    .set(auth(a))
    .send({
      productId: product,
      locationId,
      quantity: 20,
    });

  expect(original.status).toBe(201);

  // Submit two corrections simultaneously.
  const corrections = await Promise.all([
    request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId,
        quantity: -20,
        correctionOfId: original.body.id,
      }),

    request(app)
      .post('/api/movements')
      .set(auth(a))
      .send({
        productId: product,
        locationId,
        quantity: -20,
        correctionOfId: original.body.id,
      }),
  ]);

  const statuses = corrections.map((response) => response.status);

  expect(statuses.filter((status) => status === 201)).toHaveLength(1);
  expect(statuses.filter((status) => status === 409)).toHaveLength(1);

  // Confirm that only one correction was stored.
  const savedCorrections = await prisma.stockMovement.findMany({
    where: {
      correctionOfId: original.body.id,
    },
  });

  expect(savedCorrections).toHaveLength(1);

  // Confirm the original movement was not changed.
  const unchangedOriginal = await prisma.stockMovement.findUniqueOrThrow({
    where: { id: original.body.id },
  });

  expect(unchangedOriginal.quantity).toBe(20);
  });
  it('item variant codes are unique within an organisation but allowed across organisations', async () => {
    const code = `VAR-${stamp}`;
    const productA = await newProduct(a, `VAR-SKU-A-${stamp}`);
    const productB = await newProduct(b, `VAR-SKU-B-${stamp}`);

    await prisma.itemVariant.create({
      data: {
        organisationId: (await prisma.organisation.findFirstOrThrow({
          where: { users: { some: { email: `a-${stamp}@example.com` } } }
        })).id,
        productId: productA,
        name: 'Variant A',
        code
      }
    });

    await expect(
      prisma.itemVariant.create({
        data: {
          organisationId: (await prisma.organisation.findFirstOrThrow({
            where: { users: { some: { email: `a-${stamp}@example.com` } } }
          })).id,
          productId: productA,
          name: 'Duplicate Variant',
          code
        }
      })
    ).rejects.toThrow();

    await prisma.itemVariant.create({
      data: {
        organisationId: (await prisma.organisation.findFirstOrThrow({
          where: { users: { some: { email: `b-${stamp}@example.com` } } }
        })).id,
        productId: productB,
        name: 'Variant B',
        code
      }
    });
  });
  it('supports partial purchase order receiving and updates the remaining quantity', async () => {
    const product = await newProduct(a, `PO-PARTIAL-${stamp}`);
    const po = await request(app).post('/api/purchase-orders').set(auth(a)).send({
      reference: `PO-PARTIAL-${stamp}`,
      supplier: 'Acme',
      items: [{ productId: product, orderedQuantity: 5 }]
    });

    expect(po.status).toBe(201);

    const first = await request(app).post('/api/receiving').set(auth(a)).send({
      purchaseOrderId: po.body.id,
      locationId: a.locations['WH-MAIN'],
      reference: `PO-PARTIAL-DN1-${stamp}`,
      supplier: 'Acme',
      items: [1, 2, 3].map(n => ({ productId: product, identifier: `POPART${stamp}${n}` }))
    });

    expect(first.status).toBe(201);

    let list = await request(app).get('/api/purchase-orders').set(auth(a));
    let saved = list.body.find((item: { id: string }) => item.id === po.body.id);

    expect(saved.status).toBe('PARTIALLY_RECEIVED');
    expect(saved.items[0].receivedQuantity).toBe(3);
    expect(saved.items[0].orderedQuantity - saved.items[0].receivedQuantity).toBe(2);

    const second = await request(app).post('/api/receiving').set(auth(a)).send({
      purchaseOrderId: po.body.id,
      locationId: a.locations['WH-MAIN'],
      reference: `PO-PARTIAL-DN2-${stamp}`,
      supplier: 'Acme',
      items: [4, 5].map(n => ({ productId: product, identifier: `POPART${stamp}${n}` }))
    });

    expect(second.status).toBe(201);

    list = await request(app).get('/api/purchase-orders').set(auth(a));
    saved = list.body.find((item: { id: string }) => item.id === po.body.id);

    expect(saved.status).toBe('RECEIVED');
    expect(saved.items[0].receivedQuantity).toBe(5);
  });

  it('rejects purchase order over-receiving and saves no receipt', async () => {
    const product = await newProduct(a, `PO-OVER-${stamp}`);
    const po = await request(app).post('/api/purchase-orders').set(auth(a)).send({
      reference: `PO-OVER-${stamp}`,
      supplier: 'Acme',
      items: [{ productId: product, orderedQuantity: 5 }]
    });

    expect(po.status).toBe(201);

    const overReceipt = await request(app).post('/api/receiving').set(auth(a)).send({
      purchaseOrderId: po.body.id,
      locationId: a.locations['WH-MAIN'],
      reference: `PO-OVER-DN-${stamp}`,
      supplier: 'Acme',
      items: [1, 2, 3, 4, 5, 6].map(n => ({ productId: product, identifier: `POOVER${stamp}${n}` }))
    });

    expect(overReceipt.status).toBe(422);

    const list = await request(app).get('/api/purchase-orders').set(auth(a));
    const saved = list.body.find((item: { id: string }) => item.id === po.body.id);

    expect(saved.status).toBe('OPEN');
    expect(saved.items[0].receivedQuantity).toBe(0);
  });
});