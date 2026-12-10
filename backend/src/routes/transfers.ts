import { Router } from 'express';
import type { LedgerEntry } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me } from '../auth';
import { publishLedger, writeLedger } from '../ledger';
import { moveUnit, mustLocation } from '../services';
import { canDispatch, findDuplicates, normaliseIdentifier, stateAfterReceipt } from '../rules';

const router = Router();

router.get(
  '/',
  wrap(async (req, res) => {
    res.json(
      await prisma.transfer.findMany({
        where: { organisationId: me(req).organisationId },
        include: { _count: { select: { items: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    );
  }),
);

router.get(
  '/:id',
  wrap(async (req, res) => {
    const transfer = await prisma.transfer.findFirst({
      where: { id: req.params.id, organisationId: me(req).organisationId },
      include: { items: { include: { unit: { include: { product: true } } } } },
    });
    if (!transfer) throw new HttpError(404, 'Transfer not found');
    res.json(transfer);
  }),
);

// Dispatch: units leave the origin and are "in transit" (no location) until the destination receives them.
router.post(
  '/',
  wrap(async (req, res) => {
    const user = me(req);
    const orgId = user.organisationId;
    const b = z
      .object({
        fromLocationId: z.string().min(1),
        toLocationId: z.string().min(1),
        identifiers: z.array(z.string().trim().min(1)).min(1).max(500),
      })
      .parse(req.body);
    if (b.fromLocationId === b.toLocationId) throw new HttpError(400, 'Origin and destination must be different');
    const from = await mustLocation(orgId, b.fromLocationId);
    const to = await mustLocation(orgId, b.toLocationId);

    const ids = b.identifiers.map(normaliseIdentifier);
    const duplicates = findDuplicates(ids);
    if (duplicates.length) throw new HttpError(400, 'Duplicate identifiers in this transfer', duplicates);
    const units = await prisma.unit.findMany({ where: { organisationId: orgId, identifier: { in: ids } } });
    const missing = ids.filter((id) => !units.some((u) => u.identifier === id));
    if (missing.length) throw new HttpError(404, 'Unknown serial numbers / IMEIs', missing);

    const problems: string[] = [];
    for (const u of units) {
      if (u.locationId !== from.id) {
        problems.push(`${u.identifier}: not at the origin location (state ${u.state})`);
        continue;
      }
      const err = canDispatch(u.state, to.type);
      if (err) problems.push(`${u.identifier}: ${err}`);
    }
    if (problems.length) throw new HttpError(422, 'Some units cannot be transferred', problems);

    const { transfer, entries } = await prisma.$transaction(
      async (tx) => {
        const transfer = await tx.transfer.create({
          data: {
            organisationId: orgId,
            fromLocationId: from.id,
            toLocationId: to.id,
            createdById: user.id,
            items: { create: units.map((u) => ({ unitId: u.id, fromState: u.state })) },
          },
        });
        const entries: LedgerEntry[] = [];
        for (const u of units) {
          await moveUnit(tx, u, { state: 'IN_TRANSIT', locationId: null });
          entries.push(
            await writeLedger(tx, {
              organisationId: orgId,
              unitId: u.id,
              identifier: u.identifier,
              type: 'TRANSFER_DISPATCHED',
              fromLocationId: from.id,
              fromState: u.state,
              toState: 'IN_TRANSIT',
              refType: 'TRANSFER',
              refId: transfer.id,
              note: `Dispatched from ${from.name} to ${to.name}`,
              actorId: user.id,
            }),
          );
        }
        return { transfer, entries };
      },
      { timeout: 60000, maxWait: 10000 },
    );
    publishLedger(orgId, entries);
    res.status(201).json(transfer);
  }),
);

async function loadOpenTransfer(orgId: string, id: string) {
  const transfer = await prisma.transfer.findFirst({
    where: { id, organisationId: orgId },
    include: { items: { include: { unit: true } } },
  });
  if (!transfer) throw new HttpError(404, 'Transfer not found');
  if (transfer.status !== 'DISPATCHED') throw new HttpError(409, `Transfer is already ${transfer.status.toLowerCase()}`);
  return transfer;
}

router.post(
  '/:id/receive',
  wrap(async (req, res) => {
    const user = me(req);
    const transfer = await loadOpenTransfer(user.organisationId, req.params.id);
    const to = await mustLocation(user.organisationId, transfer.toLocationId);
    const newState = stateAfterReceipt(to.type);
    const entries = await prisma.$transaction(
      async (tx) => {
        const changed = await tx.transfer.updateMany({
          where: { id: transfer.id, status: 'DISPATCHED' },
          data: { status: 'RECEIVED', receivedAt: new Date() },
        });
        if (changed.count !== 1) throw new HttpError(409, 'Transfer was already processed');
        const out: LedgerEntry[] = [];
        for (const item of transfer.items) {
          await moveUnit(tx, item.unit, { state: newState, locationId: to.id });
          out.push(
            await writeLedger(tx, {
              organisationId: user.organisationId,
              unitId: item.unit.id,
              identifier: item.unit.identifier,
              type: 'TRANSFER_RECEIVED',
              toLocationId: to.id,
              fromState: 'IN_TRANSIT',
              toState: newState,
              refType: 'TRANSFER',
              refId: transfer.id,
              note: `Received at ${to.name}`,
              actorId: user.id,
            }),
          );
        }
        return out;
      },
      { timeout: 60000, maxWait: 10000 },
    );
    publishLedger(user.organisationId, entries);
    res.json({ id: transfer.id, status: 'RECEIVED' });
  }),
);

router.post(
  '/:id/cancel',
  wrap(async (req, res) => {
    const user = me(req);
    const transfer = await loadOpenTransfer(user.organisationId, req.params.id);
    const entries = await prisma.$transaction(
      async (tx) => {
        const changed = await tx.transfer.updateMany({ where: { id: transfer.id, status: 'DISPATCHED' }, data: { status: 'CANCELLED' } });
        if (changed.count !== 1) throw new HttpError(409, 'Transfer was already processed');
        const out: LedgerEntry[] = [];
        for (const item of transfer.items) {
          await moveUnit(tx, item.unit, { state: item.fromState, locationId: transfer.fromLocationId });
          out.push(
            await writeLedger(tx, {
              organisationId: user.organisationId,
              unitId: item.unit.id,
              identifier: item.unit.identifier,
              type: 'TRANSFER_CANCELLED',
              toLocationId: transfer.fromLocationId,
              fromState: 'IN_TRANSIT',
              toState: item.fromState,
              refType: 'TRANSFER',
              refId: transfer.id,
              note: 'Transfer cancelled, unit returned to origin',
              actorId: user.id,
            }),
          );
        }
        return out;
      },
      { timeout: 60000, maxWait: 10000 },
    );
    publishLedger(user.organisationId, entries);
    res.json({ id: transfer.id, status: 'CANCELLED' });
  }),
);

export default router;
