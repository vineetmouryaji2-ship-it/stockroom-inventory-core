import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me, requireAdmin } from '../auth';

const router = Router();
const userSelect = { id: true, name: true, email: true, role: true, active: true, createdAt: true } as const;

router.get(
  '/',
  wrap(async (req, res) => {
    const org = await prisma.organisation.findUniqueOrThrow({
      where: { id: me(req).organisationId },
      select: { id: true, name: true, createdAt: true },
    });
    res.json(org);
  }),
);

router.patch(
  '/',
  requireAdmin,
  wrap(async (req, res) => {
    const b = z.object({ name: z.string().trim().min(2).max(120) }).parse(req.body);
    const org = await prisma.organisation.update({
      where: { id: me(req).organisationId },
      data: { name: b.name },
      select: { id: true, name: true, createdAt: true },
    });
    res.json(org);
  }),
);

router.get(
  '/users',
  wrap(async (req, res) => {
    res.json(await prisma.user.findMany({ where: { organisationId: me(req).organisationId }, select: userSelect, orderBy: { createdAt: 'asc' } }));
  }),
);

router.post(
  '/users',
  requireAdmin,
  wrap(async (req, res) => {
    const b = z
      .object({
        name: z.string().trim().min(2).max(120),
        email: z.string().trim().email(),
        password: z.string().min(8).max(100),
        role: z.enum(['ADMIN', 'STAFF']).default('STAFF'),
      })
      .parse(req.body);
    const email = b.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'This email is already registered');
    const user = await prisma.user.create({
      data: { organisationId: me(req).organisationId, name: b.name, email, role: b.role, passwordHash: await bcrypt.hash(b.password, 10) },
      select: userSelect,
    });
    res.status(201).json(user);
  }),
);

router.get(
  '/locations',
  wrap(async (req, res) => {
    res.json(await prisma.location.findMany({ where: { organisationId: me(req).organisationId }, orderBy: { createdAt: 'asc' } }));
  }),
);

router.post(
  '/locations',
  requireAdmin,
  wrap(async (req, res) => {
    const b = z
      .object({
        name: z.string().trim().min(2).max(120),
        code: z.string().trim().min(2).max(30),
        type: z.enum(['WAREHOUSE', 'STORE', 'SERVICE_CENTRE']),
      })
      .parse(req.body);
    const location = await prisma.location.create({
      data: { organisationId: me(req).organisationId, name: b.name, code: b.code.toUpperCase(), type: b.type },
    });
    res.status(201).json(location);
  }),
);

router.patch(
  '/locations/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const b = z.object({ name: z.string().trim().min(2).max(120).optional(), active: z.boolean().optional() }).parse(req.body);
    const organisationId = me(req).organisationId;
    const result = await prisma.location.updateMany({ where: { id: req.params.id, organisationId }, data: b });
    if (result.count !== 1) throw new HttpError(404, 'Location not found');
    res.json(await prisma.location.findFirstOrThrow({ where: { id: req.params.id, organisationId } }));
  }),
);

export default router;
