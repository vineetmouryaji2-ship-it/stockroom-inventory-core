import { Router } from 'express';
import type { LedgerEntry } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me } from '../auth';
import { publishLedger, writeLedger } from '../ledger';
import { mustLocation } from '../services';
import { findDuplicates, normaliseIdentifier, receivingState } from '../rules';

const router = Router();

router.get(
  '/',
  wrap(async (req, res) => {
    res.json(
      await prisma.receiving.findMany({
        where: { organisationId: me(req).organisationId },
        include: { _count: { select: { units: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    );
  }),
);

const schema = z.object({
  locationId: z.string().min(1),
  reference: z.string().trim().min(1).max(100),
  supplier: z.string().trim().max(120).default(''),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        identifier: z.string().trim().min(3).max(64),
        kind: z.enum(['NEW', 'DEMO']).default('NEW'),
        damaged: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(500),
});

router.post(
  '/',
  wrap(async (req, res) => {
    const user = me(req);
    const orgId = user.organisationId;
    const b = schema.parse(req.body);
    const location = await mustLocation(orgId, b.locationId);
    if (location.type === 'SERVICE_CENTRE') throw new HttpError(422, 'New stock cannot be received into a service centre');

    const items = b.items.map((i) => ({ ...i, identifier: normaliseIdentifier(i.identifier) }));
    const duplicates = findDuplicates(items.map((i) => i.identifier));
    if (duplicates.length) throw new HttpError(400, 'Duplicate identifiers in this delivery', duplicates);

    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await prisma.product.count({ where: { organisationId: orgId, id: { in: productIds } } });
    if (products !== productIds.length) throw new HttpError(404, 'One or more products were not found');

    const existing = await prisma.unit.findMany({
      where: { organisationId: orgId, identifier: { in: items.map((i) => i.identifier) } },
      select: { identifier: true },
    });
    if (existing.length) throw new HttpError(409, 'Some serial numbers / IMEIs already exist', existing.map((e) => e.identifier));

    const { receiving, entries } = await prisma.$transaction(
      async (tx) => {
        const receiving = await tx.receiving.create({
          data: { organisationId: orgId, locationId: location.id, reference: b.reference, supplier: b.supplier, createdById: user.id },
        });
        const entries: LedgerEntry[] = [];
        for (const i of items) {
          const state = receivingState(i.damaged);
          const unit = await tx.unit.create({
            data: {
              organisationId: orgId,
              productId: i.productId,
              identifier: i.identifier,
              kind: i.kind,
              state,
              locationId: location.id,
              receivingId: receiving.id,
            },
          });
          entries.push(
            await writeLedger(tx, {
              organisationId: orgId,
              unitId: unit.id,
              identifier: unit.identifier,
              type: 'RECEIVED',
              toLocationId: location.id,
              toState: state,
              refType: 'RECEIVING',
              refId: receiving.id,
              note: `Delivery ${b.reference}${i.damaged ? ' (damaged on arrival)' : ''}${i.kind === 'DEMO' ? ' (demo unit)' : ''}`,
              actorId: user.id,
            }),
          );
        }
        return { receiving, entries };
      },
      { timeout: 60000, maxWait: 10000 },
    );
    publishLedger(orgId, entries);
    res.status(201).json({ ...receiving, unitCount: entries.length });
  }),
);

export default router;
