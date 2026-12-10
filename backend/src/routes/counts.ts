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
    res.json(await loadSession(me(req).organisationId, req.params.id));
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
// Missing units are written to the ledger as COUNT_MISSING. Unit states are NOT changed automatically.
router.post(
  '/:id/complete',
  wrap(async (req, res) => {
    const user = me(req);
    const session = await loadSession(user.organisationId, req.params.id);
    if (session.status !== 'OPEN') throw new HttpError(409, 'This count is already completed');

    const expected = await prisma.unit.findMany({
      where: { organisationId: user.organisationId, locationId: session.locationId },
      select: { id: true, identifier: true, state: true },
    });
    const scanned = new Set(session.scanned);
    const expectedIds = new Set(expected.map((u) => u.identifier));
    const missing = expected.filter((u) => !scanned.has(u.identifier));
    const known = await prisma.unit.findMany({
      where: { organisationId: user.organisationId, identifier: { in: [...scanned] } },
      select: { identifier: true, state: true, locationId: true },
    });
    const unexpected = [...scanned]
      .filter((i) => !expectedIds.has(i))
      .map((identifier) => {
        const k = known.find((x) => x.identifier === identifier);
        return k
          ? { identifier, reason: 'RECORDED_ELSEWHERE', state: k.state, recordedLocationId: k.locationId }
          : { identifier, reason: 'UNKNOWN' };
      });
    const result = {
      expected: expected.length,
      scanned: scanned.size,
      matched: expected.length - missing.length,
      missing: missing.map((u) => ({ identifier: u.identifier, state: u.state })),
      unexpected,
    };

    const entries: LedgerEntry[] = [];
    const completed = await prisma.$transaction(
      async (tx) => {
        const changed = await tx.countSession.updateMany({
          where: { id: session.id, status: 'OPEN' },
          data: { status: 'COMPLETED', completedAt: new Date(), result: JSON.parse(JSON.stringify(result)) },
        });
        if (changed.count !== 1) throw new HttpError(409, 'This count is already completed');
        for (const u of missing) {
          entries.push(
            await writeLedger(tx, {
              organisationId: user.organisationId,
              unitId: u.id,
              identifier: u.identifier,
              type: 'COUNT_MISSING',
              fromLocationId: session.locationId,
              toLocationId: session.locationId,
              fromState: u.state,
              toState: u.state,
              refType: 'COUNT',
              refId: session.id,
              note: 'Not found during physical count',
              actorId: user.id,
            }),
          );
        }
        return tx.countSession.findUniqueOrThrow({ where: { id: session.id } });
      },
      { timeout: 60000, maxWait: 10000 },
    );
    publishLedger(user.organisationId, entries);
    res.json(completed);
  }),
);

export default router;
