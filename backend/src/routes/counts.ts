import { Router } from 'express';
import type { LedgerEntry } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me } from '../auth';
import { publishLedger, writeLedger } from '../ledger';
import { mustLocation } from '../services';
import { normaliseIdentifier } from '../rules';

const router = Router();

router.get(
  '/',
  wrap(async (req, res) => {
    res.json(await prisma.countSession.findMany({ where: { organisationId: me(req).organisationId }, orderBy: { createdAt: 'desc' }, take: 50 }));
  }),
);

async function loadSession(orgId: string, id: string) {
  const session = await prisma.countSession.findFirst({ where: { id, organisationId: orgId } });
  if (!session) throw new HttpError(404, 'Count session not found');
  return session;
}

router.get(
  '/:id',
  wrap(async (req, res) => {
    const orgId = me(req).organisationId;
    const session = await loadSession(orgId, req.params.id);
    const records = await prisma.countRecord.findMany({ where: { organisationId: orgId, countSessionId: session.id }, orderBy: { createdAt: 'asc' } });
    res.json({ ...session, records });
  }),
);

router.post(
  '/',
  wrap(async (req, res) => {
    const user = me(req);
    const b = z.object({ locationId: z.string().min(1) }).parse(req.body);
    const location = await mustLocation(user.organisationId, b.locationId);
    const session = await prisma.countSession.create({
      data: { organisationId: user.organisationId, locationId: location.id, createdById: user.id },
    });
    res.status(201).json(session);
  }),
);

router.post(
  '/:id/scan',
  wrap(async (req, res) => {
    const orgId = me(req).organisationId;
    const b = z.object({ identifiers: z.array(z.string().trim().min(1)).min(1).max(1000) }).parse(req.body);
    const session = await loadSession(orgId, req.params.id);
    if (session.status !== 'OPEN') throw new HttpError(409, 'This count is already completed');
    const merged = [...new Set([...session.scanned, ...b.identifiers.map(normaliseIdentifier)])];
    res.json(await prisma.countSession.update({ where: { id: session.id }, data: { scanned: merged } }));
  }),
);

// Compares the scanned list with what the system says is at the location.
// A difference creates pending records only. No ledger entries and no unit changes until approval.
router.post(
  '/:id/complete',
  wrap(async (req, res) => {
    const user = me(req);
    const session = await loadSession(user.organisationId, req.params.id);
    if (session.status !== 'OPEN') throw new HttpError(409, 'This count is already completed');

    const location = await mustLocation(user.organisationId, session.locationId);
    const expected = await prisma.unit.findMany({
      where: { organisationId: user.organisationId, locationId: session.locationId },
      select: { id: true, productId: true, identifier: true, state: true },
    });
    const scanned = new Set(session.scanned);
    const expectedIds = new Set(expected.map((u) => u.identifier));
    const missing = expected.filter((u) => !scanned.has(u.identifier));
    const known = await prisma.unit.findMany({
      where: { organisationId: user.organisationId, identifier: { in: [...scanned] } },
      select: { id: true, productId: true, identifier: true, state: true, locationId: true },
    });
    const unexpected = [...scanned]
      .filter((i) => !expectedIds.has(i))
      .map((identifier) => {
        const k = known.find((x) => x.identifier === identifier);
        return k
          ? { identifier, reason: 'RECORDED_ELSEWHERE', state: k.state, recordedLocationId: k.locationId, productId: k.productId, id: k.id }
          : { identifier, reason: 'UNKNOWN' };
      });
    const result = {
      expected: expected.length,
      scanned: scanned.size,
      matched: expected.length - missing.length,
      missing: missing.map((u) => ({ identifier: u.identifier, state: u.state })),
      unexpected,
    };
    const hasDifference = missing.length > 0 || unexpected.length > 0;
    const records: { organisationId: string; countSessionId: string; itemId: string; siteId: string; identifier: string; unitId: string | null; countedQuantity: number; systemQuantity: number; difference: number; status: 'PENDING' }[] = [];
    for (const u of missing) {
      records.push({ organisationId: user.organisationId, countSessionId: session.id, itemId: u.productId, siteId: location.id, identifier: u.identifier, unitId: u.id, countedQuantity: 0, systemQuantity: 1, difference: -1, status: 'PENDING' });
    }
    for (const u of unexpected) {
      records.push({ organisationId: user.organisationId, countSessionId: session.id, itemId: u.productId || 'UNKNOWN', siteId: location.id, identifier: u.identifier, unitId: u.productId ? u.id : null, countedQuantity: 1, systemQuantity: 0, difference: 1, status: 'PENDING' });
    }

    const completed = await prisma.$transaction(
      async (tx) => {
        const changed = await tx.countSession.updateMany({
          where: { id: session.id, status: 'OPEN' },
          data: {
            status: hasDifference ? 'PENDING_APPROVAL' : 'COMPLETED',
            completedAt: new Date(),
            result: JSON.parse(JSON.stringify(result)),
          },
        });
        if (changed.count !== 1) throw new HttpError(409, 'This count is already completed');

        // One record per difference. count/system quantities are per unit (1 vs 0 or 0 vs 1).
        if (records.length) await tx.countRecord.createMany({ data: records });
        return tx.countSession.findUniqueOrThrow({ where: { id: session.id } });
      },
      { timeout: 60000, maxWait: 10000 },
    );
    res.json(completed);
  }),
);

// Approves a pending count: only now is an adjustment movement written to the ledger.
router.post(
  '/:id/approve',
  wrap(async (req, res) => {
    const user = me(req);
    const session = await loadSession(user.organisationId, req.params.id);
    if (session.status !== 'PENDING_APPROVAL') throw new HttpError(409, 'This count is not pending approval');
    const pending = await prisma.countRecord.findMany({
      where: { organisationId: user.organisationId, countSessionId: session.id, status: 'PENDING' },
    });
    if (!pending.length) throw new HttpError(409, 'There are no differences to approve');
    const result = (session.result ?? {}) as { missing?: { identifier: string; state: string }[]; unexpected?: { identifier: string; reason: string; state?: string; recordedLocationId?: string | null }[] };
    const location = await mustLocation(user.organisationId, session.locationId);
    const identifiers = [...(result.missing || []).map((m) => m.identifier), ...(result.unexpected || []).map((u) => u.identifier)];
    const units = await prisma.unit.findMany({
      where: { organisationId: user.organisationId, identifier: { in: identifiers } },
      select: { id: true, identifier: true, state: true, locationId: true },
    });

    const entries: LedgerEntry[] = [];
    const approved = await prisma.$transaction(
      async (tx) => {
        const changed = await tx.countSession.updateMany({
          where: { id: session.id, status: 'PENDING_APPROVAL' },
          data: { status: 'APPROVED', approvedAt: new Date() },
        });
        if (changed.count !== 1) throw new HttpError(409, 'This count was already processed');
        await tx.countRecord.updateMany({
          where: { organisationId: user.organisationId, countSessionId: session.id, status: 'PENDING' },
          data: { status: 'APPROVED', approvedAt: new Date() },
        });
        for (const record of pending) {
          const difference = record.difference;
          const identifier = (record as { identifier?: string }).identifier
            || (difference < 0 ? result.missing?.find((m) => m.identifier && !units.some((u) => u.identifier === m.identifier))?.identifier : undefined);
          const target = units.find((u) => u.identifier === identifier) || null;
          const state = (target?.state || (difference < 0
            ? result.missing?.find((m) => m.identifier === identifier)?.state
            : result.unexpected?.find((u) => u.identifier === identifier)?.state)) as LedgerEntry['fromState'] | undefined;
          const knownUnitId = (record as { unitId?: string | null }).unitId || target?.id;
          if (knownUnitId) {
            entries.push(
              await writeLedger(tx, {
                organisationId: user.organisationId,
                unitId: knownUnitId,
                identifier: identifier || 'UNKNOWN',
                type: 'COUNT_ADJUSTMENT',
                fromLocationId: difference < 0 ? session.locationId : location.id,
                toLocationId: difference < 0 ? session.locationId : location.id,
                fromState: state || null,
                toState: state || null,
                refType: 'COUNT',
                refId: session.id,
                note: `Count adjustment approved: counted ${record.countedQuantity}, system ${record.systemQuantity} (difference ${difference})`,
                actorId: user.id,
              }),
            );
          }
          // Unknown scanned identifiers have no unit to adjust; the pending record is still approved.
        }
        return tx.countSession.findUniqueOrThrow({ where: { id: session.id } });
      },
      { timeout: 60000, maxWait: 10000 },
    );
    publishLedger(user.organisationId, entries);
    res.json(approved);
  }),
);

export default router;
