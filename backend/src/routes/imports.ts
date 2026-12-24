import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me, requireAdmin } from '../auth';
import { validateCsv } from '../importer';
import { enqueueImport } from '../queue';

const router = Router();
const jobSelect = {
  id: true,
  fileName: true,
  status: true,
  totalRows: true,
  importedRows: true,
  correctedRows: true,
  skippedRows: true,
  errorRows: true,
  errors: true,
  report: true,
  createdAt: true,
  finishedAt: true,
} as const;
const csvSchema = z.string().min(10).max(4_000_000);

router.get(
  '/',
  wrap(async (req, res) => {
    res.json(await prisma.importJob.findMany({ where: { organisationId: me(req).organisationId }, select: jobSelect, orderBy: { createdAt: 'desc' }, take: 30 }));
  }),
);

router.get(
  '/:id',
  wrap(async (req, res) => {
    const job = await prisma.importJob.findFirst({ where: { id: req.params.id, organisationId: me(req).organisationId }, select: jobSelect });
    if (!job) throw new HttpError(404, 'Import not found');
    res.json(job);
  }),
);

// Validation only: nothing is saved. Lets the user fix problems before importing.
router.post(
  '/preview',
  requireAdmin,
  wrap(async (req, res) => {
    const b = z.object({ csv: csvSchema }).parse(req.body);
    const r = await validateCsv(me(req).organisationId, b.csv);
    res.json({ totalRows: r.totalRows, validRows: r.valid.length, errors: r.errors.slice(0, 200), sample: r.valid.slice(0, 5) });
  }),
);

router.post(
  '/',
  requireAdmin,
  wrap(async (req, res) => {
    const user = me(req);
    const b = z.object({ fileName: z.string().trim().min(1).max(200).default('stock.csv'), csv: csvSchema }).parse(req.body);
    const job = await prisma.importJob.create({
      data: { organisationId: user.organisationId, fileName: b.fileName, csv: b.csv, createdById: user.id },
      select: jobSelect,
    });
    try {
      await enqueueImport(job.id);
    } catch {
      await prisma.importJob.update({
        where: { id: job.id },
        data: { status: 'FAILED', errors: [{ row: 0, message: 'The background queue (Redis) is unavailable' }], finishedAt: new Date() },
      });
      throw new HttpError(503, 'The background queue is unavailable. Check that Redis is running.');
    }
    res.status(202).json(job);
  }),
);

export default router;
