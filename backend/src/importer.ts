import type { Category, LedgerEntry, UnitKind, UnitState } from '@prisma/client';
import { prisma } from './db';
import { parseCsv } from './csv';
import { HttpError } from './errors';
import { writeLedger, publishLedger } from './ledger';
import { emitToOrg } from './realtime';
import { normaliseIdentifier } from './rules';

export type ImportRow = {
  row: number;
  identifier: string;
  category: Category;
  brand: string;
  model: string;
  sku: string;
  locationId: string;
  kind: UnitKind;
  state: UnitState;
};
export type ImportError = { row: number; identifier?: string; message: string };

const REQUIRED = ['identifier', 'category', 'brand', 'model', 'sku', 'location_code'];
const CATEGORIES = ['PHONE', 'LAPTOP', 'TELEVISION'];
const KINDS = ['NEW', 'DEMO'];
const STATES = ['IN_STOCK', 'FAULTY', 'AT_SERVICE_CENTRE'];

// Checks every CSV row. Row numbers count data rows (1 = first row after the header).
export async function validateCsv(organisationId: string, csv: string) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new HttpError(400, 'The CSV needs a header row and at least one data row');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const missingColumns = REQUIRED.filter((c) => !header.includes(c));
  if (missingColumns.length) throw new HttpError(400, `Missing required columns: ${missingColumns.join(', ')}`);
  const col = (cells: string[], name: string) => {
    const i = header.indexOf(name);
    return i >= 0 ? (cells[i] ?? '').trim() : '';
  };

  const locations = await prisma.location.findMany({ where: { organisationId, active: true } });
  const byCode = new Map(locations.map((l) => [l.code.toUpperCase(), l]));

  const dataRows = rows.slice(1);
  const identifiers = dataRows.map((r) => normaliseIdentifier(col(r, 'identifier'))).filter(Boolean);
  const existing = new Set<string>();
  for (let i = 0; i < identifiers.length; i += 1000) {
    const found = await prisma.unit.findMany({
      where: { organisationId, identifier: { in: identifiers.slice(i, i + 1000) } },
      select: { identifier: true },
    });
    found.forEach((u) => existing.add(u.identifier));
  }

  const valid: ImportRow[] = [];
  const errors: ImportError[] = [];
  const seen = new Set<string>();

  dataRows.forEach((cells, index) => {
    const row = index + 1;
    const identifier = normaliseIdentifier(col(cells, 'identifier'));
    const fail = (message: string) => errors.push({ row, identifier: identifier || undefined, message });

    const category = col(cells, 'category').toUpperCase();
    const brand = col(cells, 'brand');
    const model = col(cells, 'model');
    const sku = col(cells, 'sku');
    const kind = (col(cells, 'kind') || 'NEW').toUpperCase();
    const state = (col(cells, 'state') || '').toUpperCase();
    const location = byCode.get(col(cells, 'location_code').toUpperCase());

    if (!identifier) return fail('identifier is required');
    if (identifier.length < 3 || identifier.length > 64) return fail('identifier must be 3 to 64 characters');
    if (!CATEGORIES.includes(category)) return fail(`category must be one of ${CATEGORIES.join(', ')}`);
    if (!brand || !model || !sku) return fail('brand, model and sku are required');
    if (!KINDS.includes(kind)) return fail(`kind must be one of ${KINDS.join(', ')}`);
    if (!location) return fail('location_code does not match an active location');
    const finalState = state || (location.type === 'SERVICE_CENTRE' ? 'AT_SERVICE_CENTRE' : 'IN_STOCK');
    if (!STATES.includes(finalState)) return fail(`state must be one of ${STATES.join(', ')}`);
    if (location.type === 'SERVICE_CENTRE' && finalState !== 'AT_SERVICE_CENTRE') {
      return fail('units at a service centre must have state AT_SERVICE_CENTRE');
    }
    if (location.type !== 'SERVICE_CENTRE' && finalState === 'AT_SERVICE_CENTRE') {
      return fail('only service centre locations can hold AT_SERVICE_CENTRE units');
    }
    if (seen.has(identifier)) return fail('duplicate identifier inside this file');
    if (existing.has(identifier)) return fail('identifier already exists in the system');
    seen.add(identifier);
    valid.push({
      row,
      identifier,
      category: category as Category,
      brand,
      model,
      sku,
      locationId: location.id,
      kind: kind as UnitKind,
      state: finalState as UnitState,
    });
  });

  return { totalRows: dataRows.length, valid, errors };
}

// Runs inside the BullMQ worker. Valid rows are imported, invalid rows are reported (never silently dropped).
export async function processImportJob(jobId: string) {
  const job = await prisma.importJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  const { organisationId } = job;
  await prisma.importJob.update({ where: { id: jobId }, data: { status: 'PROCESSING' } });
  const announce = (status: string, imported: number, failed: number, total: number) =>
    emitToOrg(organisationId, status === 'DONE' || status === 'FAILED' ? 'import:done' : 'import:progress', {
      jobId,
      status,
      importedRows: imported,
      errorRows: failed,
      totalRows: total,
    });

  try {
    const { totalRows, valid, errors } = await validateCsv(organisationId, job.csv);

    const productIds = new Map<string, string>();
    for (const r of valid) {
      if (productIds.has(r.sku)) continue;
      const product = await prisma.product.upsert({
        where: { organisationId_sku: { organisationId, sku: r.sku } },
        update: {},
        create: { organisationId, sku: r.sku, category: r.category, brand: r.brand, model: r.model },
      });
      productIds.set(r.sku, product.id);
    }

    let imported = 0;
    const entries: LedgerEntry[] = [];
    for (const r of valid) {
      try {
        const entry = await prisma.$transaction(async (tx) => {
          const unit = await tx.unit.create({
            data: {
              organisationId,
              productId: productIds.get(r.sku) as string,
              identifier: r.identifier,
              kind: r.kind,
              state: r.state,
              locationId: r.locationId,
            },
          });
          return writeLedger(tx, {
            organisationId,
            unitId: unit.id,
            identifier: unit.identifier,
            type: 'IMPORTED',
            toLocationId: r.locationId,
            toState: r.state,
            refType: 'IMPORT',
            refId: jobId,
            note: `Imported from ${job.fileName}`,
            actorId: job.createdById,
          });
        });
        imported++;
        entries.push(entry);
      } catch (e) {
        errors.push({ row: r.row, identifier: r.identifier, message: e instanceof Error ? e.message : 'Could not import' });
      }
      if ((imported + errors.length) % 50 === 0) announce('PROCESSING', imported, errors.length, totalRows);
    }

    await prisma.importJob.update({
      where: { id: jobId },
      data: {
        status: 'DONE',
        totalRows,
        importedRows: imported,
        errorRows: errors.length,
        errors: JSON.parse(JSON.stringify(errors.slice(0, 500))),
        finishedAt: new Date(),
      },
    });
    publishLedger(organisationId, entries);
    announce('DONE', imported, errors.length, totalRows);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Import failed';
    await prisma.importJob.update({
      where: { id: jobId },
      data: { status: 'FAILED', errorRows: 1, errors: [{ row: 0, message }], finishedAt: new Date() },
    });
    announce('FAILED', 0, 1, 0);
  }
}
