import type { Category, LedgerEntry, UnitKind, UnitState } from '@prisma/client';
import { prisma } from './db';
import { parseCsv } from './csv';
import { HttpError } from './errors';
import { writeLedger, publishLedger } from './ledger';
import { emitToOrg } from './realtime';
import { normaliseIdentifier } from './rules';

export type ImportRowStatus = 'loaded' | 'corrected' | 'skipped';
export type ImportRowReport = { row: number; identifier: string; status: ImportRowStatus; message: string };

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
  status: 'loaded' | 'corrected';
  corrections: string[];
};
export type ImportError = { row: number; identifier?: string; message: string };

const REQUIRED = ['identifier', 'category', 'brand', 'model', 'sku', 'location_code'];
const CATEGORIES = ['PHONE', 'LAPTOP', 'TELEVISION'];
const KINDS = ['NEW', 'DEMO'];
const STATES = ['IN_STOCK', 'FAULTY', 'AT_SERVICE_CENTRE'];

function clean(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

function noteCorrections(original: string, normalized: string, field: string, corrections: string[]) {
  if (original !== normalized) corrections.push(`${field} "${original}" -> "${normalized}"`);
}

// Checks every CSV row. Row numbers count data rows (1 = first row after the header).
export async function validateCsv(organisationId: string, csv: string) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new HttpError(400, 'The CSV needs a header row and at least one data row');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const missingColumns = REQUIRED.filter((c) => !header.includes(c));
  if (missingColumns.length) throw new HttpError(400, `Missing required columns: ${missingColumns.join(', ')}`);
  const col = (cells: string[], name: string) => {
    const i = header.indexOf(name);
    return i >= 0 ? (cells[i] ?? '') : '';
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
  const report: ImportRowReport[] = [];
  const seen = new Set<string>();

  dataRows.forEach((cells, index) => {
    const row = index + 1;
    const rawIdentifier = col(cells, 'identifier');
    const identifier = normaliseIdentifier(rawIdentifier);
    const corrections: string[] = [];
    noteCorrections(rawIdentifier, rawIdentifier.trim(), 'identifier', corrections);
    if (rawIdentifier.trim() && rawIdentifier.trim() !== identifier) corrections.push(`identifier normalized to "${identifier}"`);

    const fail = (message: string) => {
      errors.push({ row, identifier: identifier || undefined, message });
      report.push({ row, identifier: identifier || rawIdentifier.trim(), status: 'skipped', message });
    };

    const rawCategory = col(cells, 'category');
    const category = rawCategory.trim().toUpperCase();
    if (rawCategory && rawCategory !== category) corrections.push(`category "${rawCategory}" -> "${category}"`);

    const rawBrand = col(cells, 'brand');
    const brand = clean(rawBrand);
    if (rawBrand && rawBrand !== brand) corrections.push(`brand trimmed`);

    const rawModel = col(cells, 'model');
    const model = clean(rawModel);
    if (rawModel && rawModel !== model) corrections.push(`model trimmed`);

    const rawSku = col(cells, 'sku');
    const sku = clean(rawSku);
    if (rawSku && rawSku !== sku) corrections.push(`sku trimmed`);

    const rawKind = col(cells, 'kind');
    const kind = (rawKind.trim() || 'NEW').toUpperCase();
    if (!rawKind.trim()) corrections.push('kind defaulted to NEW');
    else if (rawKind !== kind) corrections.push(`kind "${rawKind}" -> "${kind}"`);

    const rawLocation = col(cells, 'location_code');
    const locationCode = rawLocation.trim().toUpperCase();
    if (rawLocation && rawLocation !== locationCode) corrections.push(`location_code "${rawLocation}" -> "${locationCode}"`);
    const location = byCode.get(locationCode);

    const rawState = col(cells, 'state');
    const stateInput = rawState.trim().toUpperCase();
    if (rawState && rawState !== stateInput) corrections.push(`state "${rawState}" -> "${stateInput}"`);

    if (!identifier) return fail('identifier is required');
    if (identifier.length < 3 || identifier.length > 64) return fail('identifier must be 3 to 64 characters');
    if (!CATEGORIES.includes(category)) return fail(`category must be one of ${CATEGORIES.join(', ')}`);
    if (!brand || !model || !sku) return fail('brand, model and sku are required');
    if (!KINDS.includes(kind)) return fail(`kind must be one of ${KINDS.join(', ')}`);
    if (!location) return fail('location_code does not match an active location');
    const finalState = stateInput || (location.type === 'SERVICE_CENTRE' ? 'AT_SERVICE_CENTRE' : 'IN_STOCK');
    if (!stateInput) corrections.push(`state defaulted to ${finalState}`);
    if (!STATES.includes(finalState)) return fail(`state must be one of ${STATES.join(', ')}`);
    if (location.type === 'SERVICE_CENTRE' && finalState !== 'AT_SERVICE_CENTRE') {
      return fail('units at a service centre must have state AT_SERVICE_CENTRE');
    }
    if (location.type !== 'SERVICE_CENTRE' && finalState === 'AT_SERVICE_CENTRE') {
      return fail('only service centre locations can hold AT_SERVICE_CENTRE units');
    }
    if (seen.has(identifier)) return fail('duplicate identifier inside this file');

    const wasCorrected = corrections.length > 0;
    const status: 'loaded' | 'corrected' = wasCorrected ? 'corrected' : 'loaded';
    const message = existing.has(identifier)
      ? 'Already loaded (no changes)'
      : wasCorrected
        ? `Loaded with corrections: ${corrections.join('; ')}`
        : 'Loaded';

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
      status,
      corrections,
    });
    report.push({ row, identifier, status, message });
  });

  return { totalRows: dataRows.length, valid, errors, report };
}

// Runs inside the BullMQ worker. Every row is reported as loaded, corrected, or skipped.
export async function processImportJob(jobId: string) {
  const job = await prisma.importJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  const { organisationId } = job;
  await prisma.importJob.update({ where: { id: jobId }, data: { status: 'PROCESSING' } });
  const announce = (status: string, imported: number, corrected: number, skipped: number, total: number) =>
    emitToOrg(organisationId, status === 'DONE' || status === 'FAILED' ? 'import:done' : 'import:progress', {
      jobId,
      status,
      importedRows: imported,
      correctedRows: corrected,
      skippedRows: skipped,
      totalRows: total,
    });

  try {
    const { totalRows, valid, errors, report } = await validateCsv(organisationId, job.csv);
    console.log(`[import ${jobId}] file=${job.fileName} rows=${totalRows}`);

    // Existing identifiers (for idempotent loads).
    const existingIds = new Set<string>();
    for (let i = 0; i < valid.length; i += 1000) {
      const chunk = valid.slice(i, i + 1000).map((r) => r.identifier);
      const found = await prisma.unit.findMany({
        where: { organisationId, identifier: { in: chunk } },
        select: { identifier: true },
      });
      found.forEach((u) => existingIds.add(u.identifier));
    }

    const productIds = new Map<string, string>();
    for (const r of valid) {
      if (existingIds.has(r.identifier)) continue; // no-op, keep DB unchanged
      if (productIds.has(r.sku)) continue;
      const product = await prisma.product.upsert({
        where: { organisationId_sku: { organisationId, sku: r.sku } },
        update: {},
        create: { organisationId, sku: r.sku, category: r.category, brand: r.brand, model: r.model },
      });
      productIds.set(r.sku, product.id);
    }

    let loaded = 0;
    let corrected = 0;
    const entries: LedgerEntry[] = [];
    for (const r of valid) {
      try {
        if (existingIds.has(r.identifier)) {
          // Idempotent: already loaded before. Count stays the same, DB unchanged.
          if (r.status === 'corrected') corrected++; else loaded++;
          continue;
        }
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
        if (r.status === 'corrected') corrected++; else loaded++;
        entries.push(entry);
      } catch (e) {
        // Unexpected failure for a row that looked valid: mark it skipped in the report.
        const message = e instanceof Error ? e.message : 'Could not import';
        const line = report.find((x) => x.row === r.row);
        if (line) {
          line.status = 'skipped';
          line.message = message;
        }
        errors.push({ row: r.row, identifier: r.identifier, message });
      }
      if ((loaded + corrected + errors.length) % 50 === 0) announce('PROCESSING', loaded, corrected, errors.length, totalRows);
    }

    const skipped = report.filter((r) => r.status === 'skipped').length;
    await prisma.importJob.update({
      where: { id: jobId },
      data: {
        status: 'DONE',
        totalRows,
        importedRows: loaded,
        correctedRows: corrected,
        skippedRows: skipped,
        errorRows: errors.length,
        errors: JSON.parse(JSON.stringify(errors.slice(0, 500))),
        report: JSON.parse(JSON.stringify(report)),
        finishedAt: new Date(),
      },
    });
    publishLedger(organisationId, entries);
    announce('DONE', loaded, corrected, skipped, totalRows);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Import failed';
    await prisma.importJob.update({
      where: { id: jobId },
      data: { status: 'FAILED', errorRows: 1, errors: [{ row: 0, message }], report: [], finishedAt: new Date() },
    });
    announce('FAILED', 0, 0, 0, 0);
  }
}
