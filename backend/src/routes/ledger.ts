import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { wrap } from '../errors';
import { me } from '../auth';

const router = Router();
const TYPES = [
  'RECEIVED',
  'IMPORTED',
  'TRANSFER_DISPATCHED',
  'TRANSFER_RECEIVED',
  'TRANSFER_CANCELLED',
  'FAULT_REPORTED',
  'SOLD',
  'COUNT_MISSING',
] as const;

// Read-only. The ledger has no create, update or delete endpoint: entries are written by the other modules only.
router.get(
  '/',
  wrap(async (req, res) => {
    const q = z
      .object({
        identifier: z.string().optional(),
        type: z.enum(TYPES).optional(),
        take: z.coerce.number().int().min(1).max(200).default(50),
        cursor: z.string().optional(),
      })
      .parse(req.query);
    const items = await prisma.ledgerEntry.findMany({
      where: {
        organisationId: me(req).organisationId,
        type: q.type,
        identifier: q.identifier ? { contains: q.identifier.trim().toUpperCase() } : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.take + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 0 } : {}),
    });
    const hasMore = items.length > q.take;
    const page = hasMore ? items.slice(0, q.take) : items;
    res.json({ items: page, nextCursor: hasMore ? items[q.take].id : null });
  }),
);

export default router;
