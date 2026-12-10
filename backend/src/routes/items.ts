import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me, requireAdmin } from '../auth';
import { publishLedger, writeLedger } from '../ledger';
import { moveUnit } from '../services';
import { canReportFault, canSell } from '../rules';

const router = Router();
const STATES = ['IN_STOCK', 'FAULTY', 'AT_SERVICE_CENTRE', 'IN_TRANSIT', 'SOLD'] as const;

// ---- Products (item master) ----
router.get(
  '/products',
  wrap(async (req, res) => {
    res.json(await prisma.product.findMany({ where: { organisationId: me(req).organisationId }, orderBy: { createdAt: 'desc' } }));
  }),
);

router.post(
  '/products',
  requireAdmin,
  wrap(async (req, res) => {
    const b = z
      .object({
        category: z.enum(['PHONE', 'LAPTOP', 'TELEVISION']),
        brand: z.string().trim().min(1).max(80),
        model: z.string().trim().min(1).max(120),
        sku: z.string().trim().min(1).max(60),
      })
      .parse(req.body);
    const product = await prisma.product.create({ data: { organisationId: me(req).organisationId, ...b, sku: b.sku.toUpperCase() } });
    res.status(201).json(product);
  }),
);

// ---- Units (individual physical items, tracked by serial number or IMEI) ----
router.get(
  '/units',
  wrap(async (req, res) => {
    const q = z
      .object({
        state: z.enum(STATES).optional(),
        locationId: z.string().optional(),
        q: z.string().optional(),
        take: z.coerce.number().int().min(1).max(500).default(100),
      })
      .parse(req.query);
    const units = await prisma.unit.findMany({
      where: {
        organisationId: me(req).organisationId,
        state: q.state,
        locationId: q.locationId,
        identifier: q.q ? { contains: q.q.trim().toUpperCase() } : undefined,
      },
      include: { product: true },
      orderBy: { updatedAt: 'desc' },
      take: q.take,
    });
    res.json(units);
  }),
);

router.get(
  '/units/:id',
  wrap(async (req, res) => {
    const organisationId = me(req).organisationId;
    const unit = await prisma.unit.findFirst({ where: { id: req.params.id, organisationId }, include: { product: true } });
    if (!unit) throw new HttpError(404, 'Unit not found');
    const history = await prisma.ledgerEntry.findMany({ where: { unitId: unit.id, organisationId }, orderBy: { createdAt: 'asc' } });
    res.json({ ...unit, history });
  }),
);

router.post(
  '/units/:id/report-fault',
  wrap(async (req, res) => {
    const user = me(req);
    const b = z.object({ note: z.string().trim().max(300).default('') }).parse(req.body ?? {});
    const unit = await prisma.unit.findFirst({ where: { id: req.params.id, organisationId: user.organisationId } });
    if (!unit) throw new HttpError(404, 'Unit not found');
    const problem = canReportFault(unit.state);
    if (problem) throw new HttpError(422, problem);
    const entry = await prisma.$transaction(async (tx) => {
      await moveUnit(tx, unit, { state: 'FAULTY', locationId: unit.locationId });
      return writeLedger(tx, {
        organisationId: user.organisationId,
        unitId: unit.id,
        identifier: unit.identifier,
        type: 'FAULT_REPORTED',
        fromLocationId: unit.locationId,
        toLocationId: unit.locationId,
        fromState: unit.state,
        toState: 'FAULTY',
        note: b.note,
        actorId: user.id,
      });
    });
    publishLedger(user.organisationId, [entry]);
    res.json(await prisma.unit.findUniqueOrThrow({ where: { id: unit.id }, include: { product: true } }));
  }),
);

router.post(
  '/units/:id/sell',
  wrap(async (req, res) => {
    const user = me(req);
    const b = z.object({ saleType: z.enum(['NEW', 'DEMO']), note: z.string().trim().max(300).default('') }).parse(req.body);
    const unit = await prisma.unit.findFirst({ where: { id: req.params.id, organisationId: user.organisationId } });
    if (!unit) throw new HttpError(404, 'Unit not found');
    const problem = canSell(unit.state, unit.kind, b.saleType);
    if (problem) throw new HttpError(422, problem);
    const entry = await prisma.$transaction(async (tx) => {
      await moveUnit(tx, unit, { state: 'SOLD', locationId: null, soldAt: new Date() });
      return writeLedger(tx, {
        organisationId: user.organisationId,
        unitId: unit.id,
        identifier: unit.identifier,
        type: 'SOLD',
        fromLocationId: unit.locationId,
        fromState: unit.state,
        toState: 'SOLD',
        note: `Sold as ${b.saleType}${b.note ? `: ${b.note}` : ''}`,
        actorId: user.id,
      });
    });
    publishLedger(user.organisationId, [entry]);
    res.json(await prisma.unit.findUniqueOrThrow({ where: { id: unit.id }, include: { product: true } }));
  }),
);

export default router;
