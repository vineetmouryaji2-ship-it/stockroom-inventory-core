
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me } from '../auth';

const router = Router();

const movementBody = z.object({
  productId: z.string().min(1),
  locationId: z.string().min(1),
  quantity: z.number().int().refine((value) => value !== 0, {
    message: 'Quantity cannot be zero',
  }),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  correctionOfId: z.string().min(1).optional(),
});

function parseBusinessDate(value?: string): Date | undefined {
  if (!value) return undefined;

  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'Invalid business date');
  }

  return date;
}

// Record a new stock movement. Positive = stock-in; negative = stock-out.
router.post(
  '/',
  wrap(async (req, res) => {
    const user = me(req);
    const body = movementBody.parse(req.body);
    const businessDate = parseBusinessDate(body.businessDate);

    const [product, location] = await Promise.all([
      prisma.product.findFirst({
        where: {
          id: body.productId,
          organisationId: user.organisationId,
        },
      }),
      prisma.location.findFirst({
        where: {
          id: body.locationId,
          organisationId: user.organisationId,
        },
      }),
    ]);

    if (!product) throw new HttpError(404, 'Product not found');
    if (!location) throw new HttpError(404, 'Location not found');

    // A correction must reverse the original movement, never edit it.
    if (body.correctionOfId) {
      const original = await prisma.stockMovement.findFirst({
        where: {
          id: body.correctionOfId,
          organisationId: user.organisationId,
        },
      });

      if (!original) throw new HttpError(404, 'Original movement not found');

      if (
        original.productId !== body.productId ||
        original.locationId !== body.locationId
      ) {
        throw new HttpError(422, 'Correction must use the original product and location');
      }

      if (body.quantity !== -original.quantity) {
        throw new HttpError(422, 'Correction quantity must reverse the original movement');
      }

      if (original.correctionOfId) {
        throw new HttpError(422, 'A correction entry cannot itself be corrected');
      }
      const existingCorrection = await prisma.stockMovement.findFirst({
  where: {
    correctionOfId: body.correctionOfId,
    organisationId: user.organisationId,
  },
});

if (existingCorrection) {
  throw new HttpError(409, 'This movement has already been corrected');
}
    }

    const movement = await prisma.stockMovement.create({
      data: {
        organisationId: user.organisationId,
        productId: body.productId,
        locationId: body.locationId,
        quantity: body.quantity,
        actorId: user.id,
        ...(businessDate ? { businessDate } : {}),
        ...(body.correctionOfId ? { correctionOfId: body.correctionOfId } : {}),
      },
      include: {
        product: true,
        location: true,
      },
    });

    res.status(201).json(movement);
  }),
);

// Retrieve append-only movement history.
router.get(
  '/',
  wrap(async (req, res) => {
    const query = z.object({
      productId: z.string().optional(),
      locationId: z.string().optional(),
      take: z.coerce.number().int().min(1).max(200).default(50),
      cursor: z.string().optional(),
    }).parse(req.query);

    const items = await prisma.stockMovement.findMany({
      where: {
        organisationId: me(req).organisationId,
        productId: query.productId,
        locationId: query.locationId,
      },
      include: {
        product: true,
        location: true,
        correctionOf: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = items.length > query.take;
    const page = hasMore ? items.slice(0, query.take) : items;

    res.json({
      items: page,
      nextCursor: hasMore ? page[page.length - 1].id : null,
    });
  }),
);

// Calculate stock-on-hand from the sum of all movement quantities.
router.get(
  '/stock-on-hand',
  wrap(async (req, res) => {
    const query = z.object({
      productId: z.string().optional(),
      locationId: z.string().optional(),
    }).parse(req.query);

    const balances = await prisma.stockMovement.groupBy({
      by: ['productId', 'locationId'],
      where: {
        organisationId: me(req).organisationId,
        productId: query.productId,
        locationId: query.locationId,
      },
      _sum: {
        quantity: true,
      },
    });

    res.json({
      items: balances.map((balance) => ({
        productId: balance.productId,
        locationId: balance.locationId,
        quantityOnHand: balance._sum.quantity ?? 0,
      })),
    });
  }),
);

// Explicitly reject attempts to modify or delete movement records.
router.put('/:id', (_req, res) => {
  res.status(405).json({ error: 'Stock movements cannot be updated. Create a correction instead.' });
});

router.patch('/:id', (_req, res) => {
  res.status(405).json({ error: 'Stock movements cannot be updated. Create a correction instead.' });
});

router.delete('/:id', (_req, res) => {
  res.status(405).json({ error: 'Stock movements cannot be deleted.' });
});

export default router;
