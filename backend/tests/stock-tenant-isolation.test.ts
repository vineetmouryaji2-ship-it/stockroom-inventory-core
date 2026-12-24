import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/db';

const app = createApp();
const run = Boolean(process.env.DATABASE_URL);
const stamp = Date.now();

type Company = {
  token: string;
  organisationId: string;
  userId: string;
  locationId: string;
  productId: string;
};

async function createCompany(label: string): Promise<Company> {
  const registration = await request(app)
    .post('/api/auth/register')
    .send({
      organisationName: `Isolation Test ${label} ${stamp}`,
      name: `Admin ${label}`,
      email: `isolation-${label}-${stamp}@example.com`,
      password: 'password123',
    });

  expect(registration.status).toBe(201);

  const token = registration.body.token as string;
  const organisationId = registration.body.user.organisationId as string;
  const userId = registration.body.user.id as string;

  const auth = { Authorization: `Bearer ${token}` };

  const locations = await request(app)
    .get('/api/organisation/locations')
    .set(auth);

  expect(locations.status).toBe(200);

  const warehouse = locations.body.find(
    (location: { code: string }) => location.code === 'WH-MAIN',
  );

  expect(warehouse).toBeTruthy();

  const product = await request(app)
    .post('/api/items/products')
    .set(auth)
    .send({
      category: 'PHONE',
      brand: 'Isolation Test',
      model: `Test Phone ${label}`,
      sku: `ISO-${label}-${stamp}`,
    });

  expect(product.status).toBe(201);

  const movement = await request(app)
    .post('/api/movements')
    .set(auth)
    .send({
      productId: product.body.id,
      locationId: warehouse.id,
      quantity: 10,
    });

  expect(movement.status).toBe(201);

  return {
    token,
    organisationId,
    userId,
    locationId: warehouse.id,
    productId: product.body.id,
  };
}

describe.skipIf(!run)('Stock tenant isolation', () => {
  let companyA: Company;
  let companyB: Company;

  beforeAll(async () => {
    companyA = await createCompany('A');
    companyB = await createCompany('B');
  });

  it('does not return Company B stock to a Company A user', async () => {
    const response = await request(app)
      .get('/api/movements/stock-on-hand')
      .set({
        Authorization: `Bearer ${companyA.token}`,
      });

    expect(response.status).toBe(200);

    const returnedProductIds = response.body.items.map(
      (item: { productId: string }) => item.productId,
    );

    expect(returnedProductIds).toContain(companyA.productId);
    expect(returnedProductIds).not.toContain(companyB.productId);
  });

  it('rejects a Company B product in a Company A stock movement at database level', async () => {
    await expect(
      prisma.stockMovement.create({
        data: {
          organisationId: companyA.organisationId,
          productId: companyB.productId,
          locationId: companyA.locationId,
          actorId: companyA.userId,
          quantity: 1,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('rejects a Company B location in a Company A stock movement at database level', async () => {
    await expect(
      prisma.stockMovement.create({
        data: {
          organisationId: companyA.organisationId,
          productId: companyA.productId,
          locationId: companyB.locationId,
          actorId: companyA.userId,
          quantity: 1,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('rejects a Company B actor in a Company A stock movement at database level', async () => {
    await expect(
      prisma.stockMovement.create({
        data: {
          organisationId: companyA.organisationId,
          productId: companyA.productId,
          locationId: companyA.locationId,
          actorId: companyB.userId,
          quantity: 1,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
  it('rejects a stock-out greater than available stock', async () => {
  const response = await request(app)
    .post('/api/movements')
    .set({
      Authorization: `Bearer ${companyA.token}`,
    })
    .send({
      productId: companyA.productId,
      locationId: companyA.locationId,
      quantity: -11,
    });

  expect(response.status).toBe(409);
  expect(response.body.error).toContain('Insufficient stock');

  const balance = await request(app)
    .get('/api/movements/stock-on-hand')
    .set({
      Authorization: `Bearer ${companyA.token}`,
    })
    .query({
      productId: companyA.productId,
      locationId: companyA.locationId,
    });

  expect(balance.status).toBe(200);
  expect(balance.body.items[0].quantityOnHand).toBe(10);
});
it('prevents concurrent stock-outs from creating negative stock', async () => {
  // Company A has 10 units available at this location.
  const requests = await Promise.all([
    request(app)
      .post('/api/movements')
      .set({ Authorization: `Bearer ${companyA.token}` })
      .send({
        productId: companyA.productId,
        locationId: companyA.locationId,
        quantity: -7,
      }),

    request(app)
      .post('/api/movements')
      .set({ Authorization: `Bearer ${companyA.token}` })
      .send({
        productId: companyA.productId,
        locationId: companyA.locationId,
        quantity: -7,
      }),
  ]);

  const statuses = requests.map((response) => response.status);

  expect(statuses.filter((status) => status === 201)).toHaveLength(1);
  expect(statuses.filter((status) => status === 409)).toHaveLength(1);

  const balance = await request(app)
    .get('/api/movements/stock-on-hand')
    .set({ Authorization: `Bearer ${companyA.token}` })
    .query({
      productId: companyA.productId,
      locationId: companyA.locationId,
    });

  expect(balance.status).toBe(200);
  expect(balance.body.items[0].quantityOnHand).toBe(3);
});
  it('does not return Company B movements when Company A supplies Company B product ID', async () => {
    const response = await request(app)
      .get('/api/movements')
      .set({
        Authorization: `Bearer ${companyA.token}`,
      })
      .query({
        productId: companyB.productId,
      });

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(0);
  });

  it('does not return Company B stock when Company A supplies Company B location ID', async () => {
    const response = await request(app)
      .get('/api/movements/stock-on-hand')
      .set({
        Authorization: `Bearer ${companyA.token}`,
      })
      .query({
        locationId: companyB.locationId,
      });

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(0);
  });

  it('rejects Company B location when Company A creates a stock movement', async () => {
    const response = await request(app)
      .post('/api/movements')
      .set({
        Authorization: `Bearer ${companyA.token}`,
      })
      .send({
        productId: companyA.productId,
        locationId: companyB.locationId,
        quantity: 1,
      });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('Location not found');
  });
});