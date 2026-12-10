import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError, wrap } from '../errors';
import { me, requireAuth, signToken } from '../auth';

const router = Router();

const publicUser = (u: { id: string; organisationId: string; role: 'ADMIN' | 'STAFF'; name: string; email: string }) => ({
  id: u.id,
  organisationId: u.organisationId,
  role: u.role,
  name: u.name,
  email: u.email,
});

const registerSchema = z.object({
  organisationName: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(100),
});

// Creates a new organisation with its first admin user and three starter locations.
router.post(
  '/register',
  wrap(async (req, res) => {
    const b = registerSchema.parse(req.body);
    const email = b.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'This email is already registered');
    const user = await prisma.user.create({
      data: {
        name: b.name,
        email,
        passwordHash: await bcrypt.hash(b.password, 10),
        role: 'ADMIN',
        organisation: {
          create: {
            name: b.organisationName,
            locations: {
              create: [
                { name: 'Main Warehouse', code: 'WH-MAIN', type: 'WAREHOUSE' },
                { name: 'City Store', code: 'STORE-1', type: 'STORE' },
                { name: 'Service Centre', code: 'SC-1', type: 'SERVICE_CENTRE' },
              ],
            },
          },
        },
      },
    });
    const safe = publicUser(user);
    res.status(201).json({ token: signToken(safe), user: safe });
  }),
);

router.post(
  '/login',
  wrap(async (req, res) => {
    const b = z.object({ email: z.string().trim().email(), password: z.string().min(1) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: b.email.toLowerCase() } });
    if (!user || !user.active || !(await bcrypt.compare(b.password, user.passwordHash))) {
      throw new HttpError(401, 'Incorrect email or password');
    }
    const safe = publicUser(user);
    res.json({ token: signToken(safe), user: safe });
  }),
);

router.get(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const user = await prisma.user.findFirst({ where: { id: me(req).id, active: true } });
    if (!user) throw new HttpError(401, 'Authentication required');
    res.json({ user: publicUser(user) });
  }),
);

export default router;
