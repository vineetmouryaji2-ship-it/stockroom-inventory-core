
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();
const run = Boolean(process.env.DATABASE_URL);
const stamp = Date.now();

type Company = {
  token: string;
  locationId: string;
  productId: string;
};

async function createCompany(label: string): Promise<Company> {
  // Register a new company and its administrator.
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
  const auth = { Authorization: `Bearer ${token}` };

  // Get the company's main warehouse.
  const locations = await request(app)
    .get('/api/organisation/locations')
    .set(auth);

  expect(locations.status).toBe(200);

  const warehouse = locations.body.find(
    (location: { code: string }) => location.code === 'WH-MAIN',
  );

  expect(warehouse).toBeTruthy();

  // Create one product for this company.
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

  // Create stock for this company's product.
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

    // Company A can see its own stock.
    expect(returnedProductIds).toContain(companyA.productId);

    // Company A must never see Company B's stock.
    expect(returnedProductIds).not.toContain(companyB.productId);
  });
});
