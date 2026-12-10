import type { Prisma, UnitState } from '@prisma/client';
import { prisma } from './db';
import { HttpError } from './errors';

export async function mustLocation(organisationId: string, id: string) {
  const location = await prisma.location.findFirst({ where: { id, organisationId } });
  if (!location) throw new HttpError(404, 'Location not found');
  if (!location.active) throw new HttpError(422, `Location ${location.name} is not active`);
  return location;
}

// Changes a unit's single state and single location. The where clause makes the update fail
// if someone else changed the unit first, so a unit can never be in two places or states.
export async function moveUnit(
  tx: Prisma.TransactionClient,
  unit: { id: string; organisationId: string; identifier: string; state: UnitState; locationId: string | null },
  data: { state: UnitState; locationId: string | null; soldAt?: Date },
) {
  const result = await tx.unit.updateMany({
    where: { id: unit.id, organisationId: unit.organisationId, state: unit.state, locationId: unit.locationId },
    data,
  });
  if (result.count !== 1) throw new HttpError(409, `Unit ${unit.identifier} was changed by someone else. Please retry.`);
}
