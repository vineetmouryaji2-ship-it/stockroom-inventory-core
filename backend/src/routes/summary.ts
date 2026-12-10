import { Router } from 'express';
import { prisma } from '../db';
import { wrap } from '../errors';
import { me } from '../auth';

const router = Router();

router.get(
  '/',
  wrap(async (req, res) => {
    const organisationId = me(req).organisationId;
    const [byState, byLocation, locations, recent] = await Promise.all([
      prisma.unit.groupBy({ by: ['state'], where: { organisationId }, _count: { _all: true } }),
      prisma.unit.groupBy({ by: ['locationId'], where: { organisationId, locationId: { not: null } }, _count: { _all: true } }),
      prisma.location.findMany({ where: { organisationId } }),
      prisma.ledgerEntry.findMany({ where: { organisationId }, orderBy: { createdAt: 'desc' }, take: 8 }),
    ]);
    res.json({
      byState: byState.map((r) => ({ state: r.state, count: r._count._all })),
      byLocation: byLocation.map((r) => {
        const loc = locations.find((l) => l.id === r.locationId);
        return { locationId: r.locationId, name: loc?.name ?? 'Unknown', type: loc?.type ?? 'WAREHOUSE', count: r._count._all };
      }),
      recent,
    });
  }),
);

export default router;
