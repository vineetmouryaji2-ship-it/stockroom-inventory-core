import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me } from '../auth';

const router = Router();

router.get(
  '/',
  wrap(async (req, res) => {
    const orders = await prisma.purchaseOrder.findMany({
      where: { organisationId: me(req).organisationId },
      include: {
        items: { include: { product: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(orders);
  }),
);

const createSchema = z.object({
  reference: z.string().trim().min(1).max(100),
  supplier: z.string().trim().max(120).default(''),
  items: z.array(
    z.object({
      productId: z.string().min(1),
      orderedQuantity: z.number().int().positive().max(100000),
    }),
  ).min(1).max(200),
});

router.post(
  '/',
  wrap(async (req, res) => {
    const user = me(req);
    const b = createSchema.parse(req.body);

    const productIds = b.items.map((item) => item.productId);

    if (new Set(productIds).size !== productIds.length) {
      throw new HttpError(400, 'A product can only appear once in a purchase order');
    }

    const productCount = await prisma.product.count({
      where: {
        organisationId: user.organisationId,
        id: { in: productIds },
      },
    });

    if (productCount !== productIds.length) {
      throw new HttpError(404, 'One or more products were not found');
    }

    const order = await prisma.purchaseOrder.create({
      data: {
        organisationId: user.organisationId,
        reference: b.reference,
        supplier: b.supplier,
        createdById: user.id,
        items: {
          create: b.items,
        },
      },
      include: {
        items: { include: { product: true } },
      },
    });

    res.status(201).json(order);
  }),
);

export default router;