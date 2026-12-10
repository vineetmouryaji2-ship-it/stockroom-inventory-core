import jwt from 'jsonwebtoken';
import type { Request, RequestHandler } from 'express';
import { config } from './config';

export type AuthUser = {
  id: string;
  organisationId: string;
  role: 'ADMIN' | 'STAFF';
  name: string;
  email: string;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthUser;
    }
  }
}

export const signToken = (user: AuthUser) => jwt.sign(user, config.jwtSecret, { expiresIn: '12h' });

export function verifyToken(token: string): AuthUser {
  const p = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload & AuthUser;
  return { id: p.id, organisationId: p.organisationId, role: p.role, name: p.name, email: p.email };
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    req.auth = verifyToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Authentication required' });
  }
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (req.auth?.role !== 'ADMIN') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
};

// The authenticated user. Every query must be scoped with user.organisationId.
export const me = (req: Request): AuthUser => req.auth as AuthUser;
